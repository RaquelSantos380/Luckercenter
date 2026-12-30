import { supabase } from "./supabaseClient.js";
const root=document.querySelector("#inventory-view"),grid=document.querySelector("#admin-pet-grid"),status=document.querySelector("#admin-status");
if(!root||!grid||!supabase)throw new Error("Painel de inventário indisponível.");
const CATEGORIES=[["pets","🐾 Pets"],["B","🧸 Brinquedos"],["P","👕 Roupas"],["V","🚗 Veículos"],["G","✨ Figurinhas"],["C","🍎 Comidas"],["S","🛒 Carrinhos"]];
const ALIASES={B:["b","brinquedo","brinquedos","toy","toys"],P:["p","roupa","roupas","clothing","wear"],V:["v","veiculo","veiculos","vehicle","vehicles"],G:["g","figurinha","figurinhas","sticker","stickers"],C:["c","comida","comidas","food","foods"],S:["s","carrinho","carrinhos","stroller","strollers"]};
let records=[],selected=new Set(),batchPending=new Set(),batchProcessed=new Set(),category="pets",sort="desc",loading=false;
const ELVEBREDD_API="https://elvebredd-value-api.vercel.app";
const ELVEBREDD_BACKUP="https://raw.githubusercontent.com/Ricky-Koe-1776/elvebredd-value-api/main/data/values.json";
let elvebreddPromise=null,elvebreddList=[];
async function loadElvebredd(){
 if(!elvebreddPromise)elvebreddPromise=(async()=>{
  let apiError;
  try{const r=await fetch(ELVEBREDD_API+"/api/pets");if(!r.ok)throw new Error("API HTTP "+r.status);const d=await r.json();const list=Array.isArray(d)?d:d.items;if(!Array.isArray(list))throw new Error("Resposta inesperada");return {list,source:"API"};}
  catch(e){apiError=e;}
  try{const r=await fetch(ELVEBREDD_BACKUP,{cache:"no-store"});if(!r.ok)throw new Error("Backup HTTP "+r.status);const d=await r.json();if(!Array.isArray(d.items))throw new Error("Backup inválido");return {list:d.items,source:"backup"};}
  catch(e){elvebreddPromise=null;throw new Error("Elvebredd indisponível. "+(apiError?.message||"API")+"; "+e.message);}
 })();
 return elvebreddPromise;
}
function elveVariant(v){
 const raw=String(v||"").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").trim().toUpperCase();
 const c=raw.replace(/[^A-Z]/g,"");
 let age="default",potion="nopotion";
 if(/^(MFR|MR|MF|M)$/.test(c))age="mega";
 else if(/^(NFR|NR|NF|N)$/.test(c))age="neon";
 else if(/^(FR|F|R)$/.test(c))age="default";
 else {
  if(/MEGA/.test(c))age="mega";
  else if(/NEON/.test(c))age="neon";
  const fly=/FLY|VOADOR|VOADORA/.test(c);
  const ride=/RIDE|MONTAVEL/.test(c);
  if(fly&&ride)potion="fly_ride";
  else if(ride)potion="ride";
  else if(fly)potion="fly";
 }
 if(c==="MFR"||c==="NFR"||c==="FR")potion="fly_ride";
 else if(c==="MR"||c==="NR"||c==="R")potion="ride";
 else if(c==="MF"||c==="NF"||c==="F")potion="fly";
 return {age,potion};
}
function elveRaw(p,v){const x=elveVariant(v),values=p?.values||{},raw=values?.[x.age]?.[x.potion]??(x.potion==="nopotion"?(values?.[x.age]?.base??p?.value):null);if(raw===null||raw===undefined||raw==="")return null;const n=Number(raw);return Number.isFinite(n)&&n>0?n:null;}
function elveMarkup(v){if(v<40)return .60;if(v<100)return .45;if(v<200)return .35;if(v<400)return .30;if(v<600)return .25;if(v<1000)return .20;return .15;}
function elvePrice(p,v){const raw=elveRaw(p,v);return raw===null?null:Math.round(raw*(1+elveMarkup(raw))*100)/100;}
function elveMatches(q,list){
 const query=normElve(q);if(query.length<2)return [];
 const distance=(a,b)=>{const row=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){let prev=row[0];row[0]=i;for(let j=1;j<=b.length;j++){const old=row[j];row[j]=Math.min(row[j]+1,row[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));prev=old;}}return row[b.length];};
 return list.map(p=>{const name=normElve(p.name);if(!name)return null;let score=name===query?1:(name.startsWith(query)?0.96:(name.includes(query)?0.9:1-distance(query,name)/Math.max(query.length,name.length)));if(name.split(" ").some(w=>w.startsWith(query)))score=Math.max(score,.82);return {p,score};}).filter(x=>x&&x.score>=.48).sort((a,b)=>b.score-a.score).slice(0,5).map(x=>x.p);
}
const el=(tag,cls="",txt="")=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt)n.textContent=txt;return n;};
const money=v=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(v||0));
const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
function normElve(v){return norm(v).replace(/[^a-z0-9]/g,"");}
function findElvePet(q,list){const key=normElve(q);if(!key)return null;return list.find(p=>p&&p.type==="pets"&&(normElve(p.name)===key||normElve(p.slug)===key))||list.find(p=>p&&(normElve(p.name)===key||normElve(p.slug)===key))||null;}
function getCategory(p){const v=norm(p.variation);for(const [k,a] of Object.entries(ALIASES))if(a.includes(v))return k;return "pets";}
function visible(){const term=norm(document.querySelector("#admin-search")?.value);return records.filter(p=>getCategory(p)===category&&(!term||norm(p.name+" "+p.variation).includes(term))).sort((a,b)=>sort==="desc"?Number(b.price)-Number(a.price):Number(a.price)-Number(b.price));}
function btn(label,cls,fn){const b=el("button",cls,label);b.type="button";b.addEventListener("click",fn);return b;}
function setStatus(s){if(status)status.textContent=s;}
const panel=el("section","bulk-manager"),heading=el("div","bulk-heading"),title=el("div");
title.append(el("p","eyebrow","FERRAMENTA DE ESTOQUE"),el("h2","","Edição em massa"));heading.append(title,btn("Atualizar","button-secondary",load));
const tabs=el("div","bulk-category-tabs"),controls=el("div","bulk-controls"),count=el("p","muted","Carregando..."),list=el("div","bulk-list");
const selectVisible=btn("Selecionar todos os visíveis","button-secondary",()=>{const rows=visible();if(rows.length&&rows.every(p=>selected.has(p.id)))rows.forEach(p=>selected.delete(p.id));else rows.forEach(p=>selected.add(p.id));render();});
function priceFilteredRows(){
 const raw=priceFilter.value.trim().replace(/\\s/g,"").replace(",",".");
 if(!raw)return visible();
 const target=Number(raw);
 if(!Number.isFinite(target)||target<0)return [];
 return visible().filter(p=>{const price=Number(p.price??0);return priceMode.value==="exact"?Math.abs(price-target)<0.005:priceMode.value==="below"?price<target:price>target;});
}
const batchButtons=[25,50,100,150,200].map(n=>btn("Selecionar "+n,"button-secondary",()=>{
 const pool=priceFilteredRows();
 if(priceFilter.value.trim()&&!pool.length){count.textContent="Nenhum item corresponde ao preço informado. Confira o critério e o valor.";return;}
 const available=pool.filter(p=>!batchProcessed.has(p.id)&&!selected.has(p.id));
 const chosen=available.slice(0,n);
 chosen.forEach(p=>{selected.add(p.id);batchPending.add(p.id);});
 render();count.textContent=chosen.length+" item(ns) selecionado(s) para este lote de "+n+"."+(priceFilter.value.trim()?" Filtro de preço aplicado.":"");
}));
const resetBatches=btn("Reiniciar lotes","button-secondary",()=>{batchProcessed.clear();batchPending.clear();selected.clear();render();count.textContent="Lotes reiniciados. Os itens podem ser selecionados novamente.";});
const priceMode=document.createElement("select");priceMode.className="bulk-price-mode";priceMode.setAttribute("aria-label","Critério de preço");for(const [v,t] of [["exact","Preço específico"],["above","Preço acima de"],["below","Preço abaixo de"]]){const o=document.createElement("option");o.value=v;o.textContent=t;priceMode.append(o);}
const priceFilter=document.createElement("input");priceFilter.className="bulk-price-filter";priceFilter.inputMode="decimal";priceFilter.placeholder="Digite o preço (R$)";priceFilter.setAttribute("aria-label","Preço para selecionar");
const selectByPrice=btn("Selecionar por preço","button-secondary",()=>{const raw=priceFilter.value.trim().replace(/\\s/g,"").replace(",","."),target=Number(raw);if(!raw||!Number.isFinite(target)||target<0){count.textContent="Digite um preço válido para selecionar.";priceFilter.focus();return;}const matches=visible().filter(p=>priceMode.value==="exact"?Math.abs(Number(p.price)-target)<0.005:priceMode.value==="below"?Number(p.price)<target:Number(p.price)>target);if(!matches.length){count.textContent="Nenhum item nesta categoria corresponde a esse preço.";return;}matches.forEach(p=>selected.add(p.id));render();count.textContent=matches.length+" pet(s) selecionado(s): "+(priceMode.value==="exact"?"valor exato ":priceMode.value==="below"?"abaixo de ":"acima de ")+money(target)+".";});
const quickToggle=btn("＋ Seleção rápida","button-secondary",()=>{quickPanel.hidden=!quickPanel.hidden;quickToggle.textContent=quickPanel.hidden?"＋ Seleção rápida":"− Fechar seleção rápida";});quickToggle.classList.add("bulk-quick-toggle");
const quickPanel=el("div","bulk-quick-panel");quickPanel.hidden=true;
const sortButton=btn("Maior preço ↓","button-secondary",()=>{sort=sort==="desc"?"asc":"desc";sortButton.textContent=sort==="desc"?"Maior preço ↓":"Menor preço ↑";render();});
const editButton=btn("Editar selecionados","",openEditor);editButton.disabled=true;
for(const [value,label] of CATEGORIES)tabs.append(btn(label,"bulk-category"+(value===category?" active":""),()=>{category=value;renderTabs();render();}));tabs.append(quickToggle);
function renderTabs(){[...tabs.children].forEach((b,i)=>b.classList.toggle("active",CATEGORIES[i][0]===category));}
quickPanel.append(selectVisible,...batchButtons,resetBatches,priceMode,priceFilter,selectByPrice);controls.append(count,sortButton,editButton);panel.append(heading,tabs,controls,quickPanel,list);
const toggle=btn("✎ Edição em massa","button-secondary",()=>{panel.hidden=!panel.hidden;if(!panel.hidden){load();panel.scrollIntoView({behavior:"smooth",block:"start"});}});
root.querySelector(".toolbar")?.append(toggle);grid.before(panel);panel.hidden=true;
function render(){
 const rows=visible();list.replaceChildren();count.textContent=rows.length+" item(ns) nesta categoria";
 selectVisible.textContent=rows.length&&rows.every(p=>selected.has(p.id))?"Desmarcar todos os visíveis":"Selecionar todos os "+rows.length+" visíveis";
 for(const pet of rows){const row=el("label","bulk-row"),check=document.createElement("input");check.type="checkbox";check.checked=selected.has(pet.id);check.addEventListener("change",()=>{if(check.checked)selected.add(pet.id);else{selected.delete(pet.id);batchPending.delete(pet.id);}render();});const img=el("img","bulk-thumb");img.src=pet.image_url||"";img.alt="";img.loading="lazy";if(!pet.image_url)img.hidden=true;img.addEventListener("error",()=>img.hidden=true);const details=el("span","bulk-details");details.append(el("strong","",pet.name),el("small","",(pet.variation||"Normal")+" · "+money(pet.price)+" · Estoque "+pet.quantity));row.append(check,img,details);list.append(row);}
 editButton.disabled=selected.size===0;editButton.textContent=selected.size?"Editar "+selected.size+" selecionado(s)":"Editar selecionados";
}
function applyElveSelection(pet,nameInput,fields,suggestions,hint,match){
 const variationInput=fields.querySelector('[data-variation-id="'+pet.id+'"]'),priceInput=fields.querySelector('[data-price-id="'+pet.id+'"]');
 if(!match||!priceInput)return;
 nameInput.value=match.name;
 const raw=elveRaw(match,variationInput?.value),value=elvePrice(match,variationInput?.value);
 suggestions.replaceChildren();suggestions.hidden=true;
 if(value===null){priceInput.value="";hint.textContent="Pet localizado no Elvebredd, mas não há valor para esta variação.";return;}
 priceInput.value=value.toFixed(2).replace(".",",");
 hint.textContent="✓ Elvebredd: "+money(raw)+" · acréscimo "+Math.round(elveMarkup(raw)*100)+"% · novo preço Lucker: "+money(value);
}
function updateElveEntry(pet,nameInput,fields,suggestions,hint){
 if(!nameInput||!suggestions||!hint)return;
 const priceInput=fields.querySelector('[data-price-id="'+pet.id+'"]');
 if(category!=="pets"){suggestions.hidden=true;hint.textContent="Elvebredd automático é aplicado somente a pets; esta categoria mantém preço manual.";return;}
 const typed=nameInput.value.trim();
 if(priceInput)priceInput.value="";
 if(!elvebreddList.length){hint.textContent="Carregando valores atualizados do Elvebredd...";return;}
 const normalized=normElve(typed);
 const exact=normalized?findElvePet(typed,elvebreddList):null;
 if(exact){applyElveSelection(pet,nameInput,fields,suggestions,hint,exact);return;}
 const matches=elveMatches(typed,elvebreddList);suggestions.replaceChildren();
 matches.forEach(match=>{
  const b=btn(match.name+" · selecionar","button-secondary",()=>applyElveSelection(pet,nameInput,fields,suggestions,hint,match));
  b.style.width="100%";
  // Android/mobile: confirma a sugestão no primeiro toque, sem depender do segundo clique.
  b.addEventListener("pointerdown",e=>{if(e.pointerType==="touch")applyElveSelection(pet,nameInput,fields,suggestions,hint,match);});
  suggestions.append(b);
 });
 suggestions.hidden=!matches.length;
 hint.textContent=!normalized?"Digite o nome do pet para consultar o Elvebredd.":(matches.length?"Pet ainda não confirmado. Toque no nome correto para preencher o preço automaticamente.":"Pet não encontrado no Elvebredd. Confira a escrita do nome.");
}
function openEditor(){
 const chosen=records.filter(p=>selected.has(p.id));if(!chosen.length)return;
 const overlay=el("div","editor-overlay");overlay.id="bulk-editor";const box=el("section","editor-panel bulk-editor-panel");box.setAttribute("role","dialog");box.setAttribute("aria-modal","true");
 box.append(el("p","eyebrow","EDIÇÃO EM MASSA"),el("h2","",chosen.length+" item(ns) selecionado(s)"));
 const shared=el("div","bulk-shared-price"),sharedLabel=el("label","","Aplicar o mesmo preço a todos"),sharedInput=document.createElement("input");sharedInput.inputMode="decimal";sharedInput.placeholder="Ex.: 25,90";sharedLabel.append(sharedInput);
 const sharedHint=el("small","muted","Você também pode editar o preço de cada item individualmente.");
 const apply=btn("Aplicar preço em todos","button-secondary",()=>{const v=Number(sharedInput.value.trim().replace(",","."));if(!sharedInput.value.trim()||!Number.isFinite(v)||v<0){sharedHint.textContent="Digite um preço válido.";return;}chosen.forEach(p=>{const f=box.querySelector('[data-price-id="'+p.id+'"]');if(f)f.value=v.toFixed(2).replace(".",",");});sharedHint.textContent="Preço aplicado. Confira os valores antes de salvar.";});
 shared.append(sharedLabel,apply,sharedHint);box.append(shared);
 const form=document.createElement("form");form.className="bulk-edit-form";form.setAttribute("autocomplete","off");
 for(const pet of chosen){const item=el("article","bulk-edit-item"),top=el("div","bulk-edit-top"),image=el("img","bulk-thumb");image.src=pet.image_url||"";image.alt="";if(!pet.image_url)image.hidden=true;top.append(image,el("strong","",pet.name));item.append(top);const fields=el("div","bulk-edit-fields");
  for(const [labelText,key,value] of [["Nome (nome do Elvebredd)","name",""],["Variação","variation",String(pet.variation||"").trim().toLowerCase()==="normal"?"":pet.variation||""],["Preço (R$)","price",String(pet.price).replace(".",",")]]){const label=el("label","",labelText),input=document.createElement("input");input.value=value;input.required=true;input.dataset[key+"Id"]=pet.id;input.name=key==="name"?"elve-pet-"+pet.id:key+"_"+pet.id;input.setAttribute("autocomplete","off");input.setAttribute("autocorrect","off");input.setAttribute("spellcheck","false");if(key==="price")input.inputMode="decimal";label.append(input);fields.append(label);if(key==="name"){const suggestions=el("div","elve-bulk-suggestions");suggestions.hidden=true;fields.append(suggestions);input.addEventListener("input",()=>updateElveEntry(pet,input,fields,suggestions,fields.querySelector(".elve-bulk-hint")));input.addEventListener("change",()=>updateElveEntry(pet,input,fields,suggestions,fields.querySelector(".elve-bulk-hint")));}if(key==="variation")input.addEventListener("input",()=>updateElveEntry(pet,fields.querySelector('[data-name-id="'+pet.id+'"]'),fields,fields.querySelector(".elve-bulk-suggestions"),fields.querySelector(".elve-bulk-hint"))); }
  const nameHint=fields.querySelector(".elve-bulk-suggestions");if(nameHint){const hint=el("small","muted","");hint.className="elve-bulk-hint";hint.style.gridColumn="1/-1";fields.append(hint);if(fields.querySelector('[data-name-id="'+pet.id+'"]').value.trim())updateElveEntry(pet,fields.querySelector('[data-name-id="'+pet.id+'"]'),fields,nameHint,hint);else hint.textContent="Nome vazio: digite o nome correto do pet para buscar no Elvebredd.";}
  item.append(fields);form.append(item);
 }
 const actions=el("div","editor-actions"),cancel=btn("Voltar","button-secondary",()=>overlay.remove()),save=el("button","","Salvar alterações");save.type="submit";actions.append(cancel,save);form.append(actions);
 const hint=el("p","muted","As alterações ficam como rascunho. Para atualizar a loja, use Salvar e publicar.");
 form.addEventListener("submit",async e=>{e.preventDefault();if(loading)return;const updates=[];
  for(const pet of chosen){const name=form.querySelector('[data-name-id="'+pet.id+'"]').value.trim(),variation=form.querySelector('[data-variation-id="'+pet.id+'"]').value.trim(),price=Number(form.querySelector('[data-price-id="'+pet.id+'"]').value.trim().replace(/\s/g,"").replace(",","."));if(!name||!Number.isFinite(price)||price<0){hint.textContent="Confira os nomes e preços. Nada foi salvo.";return;}updates.push({pet,name,variation,price});}
  loading=true;save.disabled=true;save.textContent="Salvando...";
  try{for(const x of updates){const {error}=await supabase.from("pets").update({name:x.name,variation:x.variation,price:x.price}).eq("id",x.pet.id);if(error)throw new Error(x.pet.name+": "+error.message);}batchPending.forEach(id=>{if(chosen.some(x=>x.pet.id===id))batchProcessed.add(id);});batchPending.clear();overlay.remove();selected.clear();await load();setStatus("Edição em massa salva como rascunho. Os itens deste lote foram concluídos; selecione o próximo lote para aplicar outro preço. Clique em Salvar e publicar para atualizar o catálogo.");}
  catch(error){hint.textContent="Falha ao salvar: "+error.message;save.disabled=false;save.textContent="Tentar novamente";}finally{loading=false;}
 });
 box.append(form,hint);overlay.append(box);overlay.addEventListener("click",e=>{if(e.target===overlay)overlay.remove();});document.body.append(overlay);
}
async function load(){if(!elvebreddList.length){loadElvebredd().then(r=>{elvebreddList=(r.list||[]).filter(x=>x&&x.name);document.querySelectorAll(".bulk-edit-item").forEach(item=>{const name=item.querySelector("[data-name-id]"),id=name?.dataset.nameId,fields=name?.closest(".bulk-edit-fields");if(!name||!fields)return;updateElveEntry(records.find(p=>p.id===id)||{},name,fields,fields.querySelector(".elve-bulk-suggestions"),fields.querySelector(".elve-bulk-hint"));});}).catch(e=>console.warn("Elvebredd:",e.message));}if(loading)return;loading=true;count.textContent="Carregando inventário...";try{const {data,error}=await supabase.from("pets").select("*").eq("archived",false).order("name");if(error)throw error;records=data||[];selected=new Set([...selected].filter(id=>records.some(p=>p.id===id)));render();}catch(error){count.textContent="Não foi possível carregar: "+error.message;}finally{loading=false;}}
document.querySelector("#admin-search")?.addEventListener("input",render);
supabase.auth.getSession().then(async({data})=>{const user=data?.session?.user;if(user){const {data:admin}=await supabase.from("admin_users").select("user_id").eq("user_id",user.id).maybeSingle();if(admin)load();}});
supabase.auth.onAuthStateChange((_event,session)=>{if(session?.user)load();else{records=[];selected.clear();render();}});
