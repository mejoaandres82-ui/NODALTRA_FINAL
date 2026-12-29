import "dotenv/config";
import { createServer } from "node:http";
import { URL } from "node:url";
import { config, readiness } from "./config.mjs";
import { query } from "./db.mjs";
import { searchPlaces } from "./providers/google-places.mjs";
import { businessDiscovery } from "./providers/instagram.mjs";
import { screenBusiness } from "./providers/gemini.mjs";
import { validateOrganization, normalizeScreening, SEGMENTS } from "./screening.mjs";
import { listLeads, createLead, saveScreening, addActivity, listTasks, updateTask } from "./repository.mjs";
import { readFile } from "node:fs/promises";
import { mapAcquisitionFlowRow } from "./flow-observability.mjs";

const mime = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".svg":"image/svg+xml" };
function send(res, status, body, type="application/json; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(type.startsWith("application/json") ? JSON.stringify(body) : body);
}
async function body(req) {
  let raw = "";
  for await (const chunk of req) { raw += chunk; if (raw.length > 1_000_000) throw new Error("Request too large."); }
  return raw ? JSON.parse(raw) : {};
}
function authorized(req) {
  return config.adminToken && req.headers.authorization === `Bearer ${config.adminToken}`;
}
async function handler(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (req.method === "GET" && url.pathname === "/api/health") return send(res, 200, { status:"ok", readiness:readiness() });
  if (url.pathname.startsWith("/api/") && !authorized(req)) return send(res, 401, { error:"Unauthorized. Configure ADMIN_TOKEN and send a Bearer token." });
  try {

  if (req.method === "GET" && url.pathname === "/api/flows") {
    const rawLimit=Number(url.searchParams.get("limit")||"100");
    if(!Number.isSafeInteger(rawLimit)||rawLimit<1||rawLimit>200)return send(res,400,{error:"Flow event limit must be between 1 and 200."});
    const flowKey=String(url.searchParams.get("flowKey")||"");
    if(flowKey&&!/^[a-z][a-z0-9_.-]{1,79}$/.test(flowKey))return send(res,400,{error:"Invalid flow key."});
    const values=[];let filter="";
    if(flowKey){values.push(flowKey);filter="WHERE flow_key=$1";}
    values.push(rawLimit);
    const {rows}=await query(
      "SELECT event_id,flow_run_id,flow_key,stage_key,outcome,sequence,occurred_at " +
      "FROM flow_events e JOIN flow_run_refs r ON r.flow_run_id=e.flow_run_id " +
      "WHERE NOT ((r.source_kind='lead' AND EXISTS (SELECT 1 FROM organizations o WHERE o.id=r.source_ref AND o.segment='restaurants')) " +
      "OR (r.source_kind='discovery' AND EXISTS (SELECT 1 FROM discovery_runs d WHERE d.id=r.source_ref AND d.segment='restaurants'))) " +
      (filter ? "AND "+filter.slice(6) : "") +
      " ORDER BY e.occurred_at DESC,e.sequence DESC LIMIT $"+values.length,
      values
    );
    return send(res,200,{view:"workspace",events:rows.map(mapAcquisitionFlowRow)});
  }

    if (req.method === "GET" && url.pathname === "/api/config") return send(res, 200, { campaign:{ name:"Querétaro Market Discovery", target:1000, segments:SEGMENTS }, readiness:readiness() });
    if (req.method === "GET" && url.pathname === "/api/tasks") return send(res, 200, { tasks:await listTasks() });
    const taskMatch = url.pathname.startsWith("/api/tasks/") ? url.pathname.split("/")[3] : null;
    if (req.method === "PATCH" && taskMatch && /^[0-9a-f-]+$/.test(taskMatch)) {
      const input = await body(req);
      if (!["completed","cancelled"].includes(input.status)) return send(res, 400, { error:"Task status must be completed or cancelled." });
      const task = await updateTask(taskMatch, input.status);
      if (!task) return send(res, 404, { error:"Task not found." });
      return send(res, 200, { task });
    }
    if (req.method === "GET" && url.pathname === "/api/leads") {
      const segment = url.searchParams.get("segment") || undefined;
      if (segment && !SEGMENTS.includes(segment)) return send(res, 400, { error:"Unsupported NODALTRA segment." });
      const leads = await listLeads({ segment, status:url.searchParams.get("status") || undefined, limit:url.searchParams.get("limit") || 100 });
      return send(res, 200, { leads });
    }
    if (req.method === "POST" && url.pathname === "/api/discovery/places") {
      const input = await body(req);
      const searchQuery = String(input.query || "").trim().slice(0, 500);
      const segment = String(input.segment || "producers").trim();
      if (!searchQuery) return send(res, 400, { error:"A discovery query is required." });
      if (!SEGMENTS.includes(segment)) return send(res, 400, { error:"Unsupported NODALTRA segment." });
      const result = await searchPlaces({ query:searchQuery, pageSize:input.pageSize || 10 });
      // Provider results are deliberately transient; only place IDs may be retained by this app.
      await query("INSERT INTO discovery_runs (provider,query,segment,status,result_count) VALUES ('google_places_new',$1,$2,'completed',$3)", [searchQuery, segment, result.results.length]);
      return send(res, 200, result);
    }
    if (req.method === "POST" && url.pathname === "/api/research/instagram") {
      const input = await body(req);
      const username = String(input.username || "").replace(/^@/, "").trim();
      if (!/^[a-zA-Z0-9._]{1,30}$/.test(username)) return send(res, 400, { error:"Enter a valid public professional-account username." });
      const result = await businessDiscovery(username);
      return send(res, 200, { provider:"meta_graph_business_discovery", result, persistence:"transient; create a CRM record only after independent verification" });
    }
    if (req.method === "POST" && url.pathname === "/api/leads") {
      const input = validateOrganization(await body(req));
      const lead = await createLead(input);
      return send(res, 201, { lead });
    }
    const screenMatch = url.pathname.match(/^\/api\/leads\/([0-9a-f-]+)\/screen$/);
    if (req.method === "POST" && screenMatch) {
      const id = screenMatch[1];
      const { rows } = await query("SELECT * FROM organizations WHERE id=$1 AND segment = ANY($2::text[])", [id, SEGMENTS]);
      if (!rows[0]) return send(res, 404, { error:"Lead not found." });
      const ai = await screenBusiness(rows[0]);
      const screening = normalizeScreening(ai);
      const saved = await saveScreening(id, config.geminiModel, screening);
      return send(res, 200, { screening:saved, recommendedNextStep:screening.recommendedNextStep });
    }
    const activityMatch = url.pathname.match(/^\/api\/leads\/([0-9a-f-]+)\/activities$/);
    if (req.method === "POST" && activityMatch) {
      const input = await body(req);
      const activity = await addActivity(activityMatch[1], String(input.kind || "note"), String(input.body || ""));
      if (!activity) return send(res, 404, { error:"Lead not found in an active NODALTRA segment." });
      return send(res, 201, { activity });
    }
    if (req.method === "PATCH" && /^\/api\/leads\/[0-9a-f-]+$/.test(url.pathname)) {
      const id = url.pathname.split("/")[3];
      const input = await body(req);
      const allowed = ["relationship_status","verification_status","notes"];
      const sets = [];
      const values = [];
      for (const key of allowed) if (input[key] !== undefined) { values.push(input[key]); sets.push(`${key}=$${values.length}`); }
      if (!sets.length) return send(res, 400, { error:"No editable fields supplied." });
      values.push(id);
      const idParameter = values.length;
      const { rows } = await query(`UPDATE organizations SET ${sets.join(",")}, updated_at=now() WHERE id=$${idParameter} AND segment = ANY($${idParameter+1}::text[]) RETURNING *`, [...values, SEGMENTS]);
      if (!rows[0]) return send(res, 404, { error:"Lead not found." });
      return send(res, 200, { lead:rows[0] });
    }
    if (req.method === "GET" && !url.pathname.startsWith("/api/")) {
      const path = url.pathname === "/" ? "/index.html" : url.pathname;
      if (path.includes("..")) return send(res, 400, { error:"Invalid path." });
      const ext = path.slice(path.lastIndexOf("."));
      try { return send(res, 200, await readFile(new URL(`../public${path}`, import.meta.url), "utf8"), mime[ext] || "text/plain"); }
      catch { return send(res, 404, "Not found", "text/plain"); }
    }
    return send(res, 404, { error:"Route not found." });
  } catch (error) {
    return send(res, 400, { error:error.message || "Request failed." });
  }
}
if (!config.adminToken && process.env.NODE_ENV === "production") {
  throw new Error("ADMIN_TOKEN is required in production.");
}
createServer(handler).listen(config.port, config.host, () => {
  process.stdout.write(`NODALTRA Acquisition OS listening on http://${config.host}:${config.port}\n`);
});
