let token = sessionStorage.getItem("nodaltra_admin_token") || "";
const $ = (id) => document.getElementById(id);
$("connect-admin")?.addEventListener("click", () => {
  const value = prompt("Paste your ADMIN_TOKEN. It is stored only for this browser session.");
  if (value) { token = value.trim(); sessionStorage.setItem("nodaltra_admin_token", token); loadLeads(); loadFlows(); }
});
async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type":"application/json", ...(token ? { Authorization:`Bearer ${token}` } : {}), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}
function esc(value="") { return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function safeGoogleMapsUrl(value) {
  try {
    const url = new URL(String(value ?? ""));
    if (url.protocol !== "https:" || !["google.com", "www.google.com", "maps.google.com", "maps.app.goo.gl"].includes(url.hostname.toLowerCase())) return "";
    return url.toString();
  } catch { return ""; }
}
async function loadStatus() {
  try {
    const data = await fetch("/api/health").then(r=>r.json());
    const r = data.readiness;
    $("provider-status").textContent = [r.googlePlaces&&"Places",r.gemini&&"Gemini",r.database&&"DB"].filter(Boolean).length + "/3";
    $("provider-detail").textContent = "Configured connectors";
  } catch { $("provider-status").textContent = "Offline"; }
}
async function loadTasks() {
  try {
    const { tasks } = await api("/api/tasks");
    $("task-list").innerHTML = tasks.map(t=>`<div class="result"><div><strong>${esc(t.title)}</strong><small>${esc(t.organization_name)} · ${esc(t.segment)} · ${esc(t.task_type)}</small></div><button class="secondary" data-task-id="${esc(t.id)}">Complete</button></div>`).join("") || '<div class="notice">No pending actions.</div>';
    $("task-list").querySelectorAll("[data-task-id]").forEach(btn=>btn.addEventListener("click",async()=>{await api(`/api/tasks/${encodeURIComponent(btn.dataset.taskId)}`,{method:"PATCH",body:JSON.stringify({status:"completed"})});loadTasks();}));
  } catch(e) { $("task-list").innerHTML = `<div class="notice">${esc(e.message)}</div>`; }
}
async function loadLeads() {
  try {
    const { leads } = await api("/api/leads");
    $("lead-count").textContent = leads.length;
    $("lead-rows").innerHTML = leads.map(l=>`<tr><td><strong>${esc(l.name)}</strong><br><small>${esc(l.city)}</small></td><td>${esc(l.segment)}</td><td>${esc(l.verification_status)}</td><td>${esc(l.relationship_status)}</td><td>${l.score ?? "—"}</td><td><button class="secondary" data-screen-id="${esc(l.id)}">AI screen</button></td></tr>`).join("") || '<tr><td colspan="6" class="empty">No CRM organizations yet. Search and manually add verified businesses.</td></tr>';
    $("lead-rows").querySelectorAll("[data-screen-id]").forEach(btn=>btn.addEventListener("click",()=>runScreening(btn.dataset.screenId,btn)));
  } catch (e) { $("lead-rows").innerHTML = `<tr><td colspan="6" class="empty">${esc(e.message)} — use Connect admin and enter ADMIN_TOKEN.</td></tr>`; }
}
$("search-form").addEventListener("submit", async e => {
  e.preventDefault();
  $("search-state").textContent = "Calling Google Places API…";
  $("search-results").innerHTML = "";
  try {
    const query = $("search-query").value.trim();
    const segment = $("search-segment").value;
    const data = await api("/api/discovery/places", { method:"POST", body:JSON.stringify({ query, segment, pageSize:10 }) });
    $("search-state").textContent = `${data.results.length} live results from Google Maps. Review in Google Maps; do not copy its name or address into CRM. Only Place IDs may be retained.`;
    $("search-results").innerHTML = data.results.map((p,i)=>`<div class="result"><div><strong>${esc(p.displayName || "Unnamed place")}</strong><small>${esc(p.primaryType || "Type not supplied")} · Place ID: ${esc(p.placeId)}</small>${safeGoogleMapsUrl(p.mapsUrl) ? `<small><a target="_blank" rel="noopener noreferrer" href="${esc(safeGoogleMapsUrl(p.mapsUrl))}">Open in Google Maps</a></small>` : ""}</div><button data-index="${i}">Review / add</button></div>`).join("");
    $("search-results").querySelectorAll("button").forEach(btn=>btn.addEventListener("click",()=>addFromResult(data.results[Number(btn.dataset.index)],segment)));
  } catch (e) { $("search-state").textContent = e.message; }
});
async function runScreening(id, button) {
  button.disabled = true; button.textContent = "Screening…";
  try {
    const data = await api(`/api/leads/${encodeURIComponent(id)}/screen`, { method:"POST", body:"{}" });
    alert(`AI score: ${data.screening.score}/100\\n${data.screening.rationale}\\nNext: ${data.recommendedNextStep}\\nHuman review required.`);
    await loadLeads();
  } catch (error) { alert(error.message); button.disabled = false; button.textContent = "AI screen"; }
}
async function addFromResult(place, segment) {
  const confirmed = confirm("Create a CRM record linked to this Place ID? You must enter the organization name from an independent source, not copy it from Google Maps.");
  if (!confirmed) return;
  try {
    const name = prompt("Enter the independently verified organization name:");
    if (!name) return;
    await api("/api/leads", { method:"POST", body:JSON.stringify({ name, segment, source:"independent_operator_verification", placeId:place.placeId, notes:"Place ID retained; organization name supplied by operator after independent verification." }) });
    await loadLeads(); await loadTasks();
    $("search-state").textContent = "CRM record created as needs_review. Only the Place ID and operator-entered note are retained.";
  } catch(e) { $("search-state").textContent = e.message; }
}
$("refresh").addEventListener("click", loadLeads);
$("refresh-tasks").addEventListener("click", loadTasks);
$("refresh-flows").addEventListener("click", loadFlows);
loadStatus(); loadLeads(); loadTasks();

$("instagram-form").addEventListener("submit", async e => {
  e.preventDefault();
  $("instagram-state").textContent = "Calling authorized Meta Graph API…";
  $("instagram-result").textContent = "";
  try {
    const username = $("instagram-username").value.trim();
    const data = await api("/api/research/instagram", { method:"POST", body:JSON.stringify({ username }) });
    $("instagram-result").textContent = JSON.stringify(data.result, null, 2);
    $("instagram-state").textContent = "Research returned. Results are transient; verify independently before CRM entry.";
  } catch (error) { $("instagram-state").textContent = error.message; }
});

let acquisitionFlowEvents=[], selectedAcquisitionFlow="";
const flowOutcomeLabels={succeeded:"Completed",waiting:"Waiting",review_required:"Human review",rejected:"Rejected",failed:"Failed",blocked:"Blocked",skipped:"Skipped"};
function acquisitionFlowGroups(){
 const map=new Map();
 for(const event of acquisitionFlowEvents){
  const group=map.get(event.flowRunId);
  if(group)group.events.push(event);
  else map.set(event.flowRunId,{flowRunId:event.flowRunId,flowKey:event.flowKey,events:[event]});
 }
 return [...map.values()].map(group=>({...group,events:group.events.sort((a,b)=>a.sequence-b.sequence)}))
  .sort((a,b)=>String(b.events.at(-1)?.occurredAt||"").localeCompare(String(a.events.at(-1)?.occurredAt||"")));
}
async function loadFlows(){
 if(!token){$("flow-stages").innerHTML='<div class="notice">Connect admin to load flows. This system is authorized as a workspace, not per user.</div>';return;}
 $("flow-stages").textContent="Loading persisted process stages…";
 try{
  const result=await api("/api/flows?limit=200");
  acquisitionFlowEvents=Array.isArray(result.events)?result.events:[];
  const groups=acquisitionFlowGroups();
  if(!groups.some(group=>group.flowRunId===selectedAcquisitionFlow))selectedAcquisitionFlow=groups[0]?.flowRunId||"";
  renderAcquisitionFlows();
  $("flow-updated").textContent="Updated "+new Intl.DateTimeFormat("en-US",{timeStyle:"short"}).format(new Date());
 }catch(error){acquisitionFlowEvents=[];selectedAcquisitionFlow="";renderAcquisitionFlows();$("flow-stages").textContent=error.message;}
}
function renderAcquisitionFlows(){
 const groups=acquisitionFlowGroups();
 $("flow-count").textContent=acquisitionFlowEvents.length+" stages";
 $("flow-run-count").textContent=groups.length+" runs";
 $("flow-runs").innerHTML=groups.map(group=>{
  const last=group.events.at(-1);
  return '<button class="flow-run '+(group.flowRunId===selectedAcquisitionFlow?"active":"")+'" data-flow-run="'+esc(group.flowRunId)+'"><strong>'+esc(group.flowKey.replaceAll("_"," "))+'</strong><small>'+group.events.length+' stages · '+esc(new Date(last.occurredAt).toLocaleString())+'</small></button>';
 }).join("")||'<div class="notice">No persisted process stages for this workspace yet.</div>';
 const selected=groups.find(group=>group.flowRunId===selectedAcquisitionFlow);
 if(!selected){$("flow-stages").innerHTML='<div class="notice">Select a lead flow or record a verified acquisition operation.</div>';$("flow-inspector").textContent="No stage selected.";return;}
 $("flow-stages").innerHTML='<div class="flow-stage-track">'+selected.events.map((event,index)=>{
  const css=event.outcome==="succeeded"?"ok":event.outcome==="waiting"?"wait":event.outcome==="review_required"?"review":"bad";
  return (index?'<span class="flow-arrow">→</span>':"")+'<button class="flow-stage '+css+'" data-flow-event="'+esc(event.eventId)+'"><small>'+String(index+1).padStart(2,"0")+'</small><strong>'+esc(event.stageKey.replaceAll("_"," "))+'</strong><em>'+esc(flowOutcomeLabels[event.outcome]||event.outcome)+'</em></button>';
 }).join("")+'</div>';
 showAcquisitionFlowEvent(selected.events.at(-1).eventId);
}
function showAcquisitionFlowEvent(eventId){
 const event=acquisitionFlowEvents.find(item=>item.eventId===eventId);if(!event)return;
 $("flow-inspector").innerHTML='<div class="eyebrow">STAGE INSPECTOR</div><strong>'+esc(event.stageKey.replaceAll("_"," "))+'</strong><span>Outcome: '+esc(flowOutcomeLabels[event.outcome]||event.outcome)+'</span><small>Sequence '+event.sequence+' · '+esc(new Date(event.occurredAt).toLocaleString())+'</small>';
}
$("flow-runs").addEventListener("click",event=>{
 const button=event.target.closest("[data-flow-run]");if(!button)return;
 selectedAcquisitionFlow=button.dataset.flowRun;renderAcquisitionFlows();
});
$("flow-stages").addEventListener("click",event=>{
 const button=event.target.closest("[data-flow-event]");if(!button)return;
 showAcquisitionFlowEvent(button.dataset.flowEvent);
});
document.querySelector('a.nav[href="#flows"]')?.addEventListener("click",()=>void loadFlows());
