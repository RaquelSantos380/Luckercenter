import { supabase } from "./supabaseClient.js";
const root=document.querySelector("#inventory-view"),grid=document.querySelector("#admin-pet-grid"),status=document.querySelector("#admin-status");
if(!root||!grid||!supabase)throw new Error("Painel de inventário indisponível.");
const CATEGORIES=[["pets","🐾 Pets"],["B","🧸 Brinquedos"],["P","👕 Roupas"],["V","🚗 Veículos"],["G","✨ Figurinhas"],["C","🍎 Comidas"],["S","🛒 Carrinhos"]];
const ALIASES={B:["b","brinquedo","brinquedos","toy","toys"],P:["p","roupa","roupas","clothing","wear"],V:["v","veiculo","veiculos","vehicle","vehicles"],G:["g","figurinha","figurinhas","sticker","stickers"],C:["c","comida","comidas","food","foods"],S:["s","carrinho","carrinhos","stroller","strollers"]};
let records=[],selected=new Set(),category="pets",sort="desc",loading=false;
const el=(tag,cls="",txt="")=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt)n.textContent=txt;return n;};
const money=v=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(v||0));
const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
function getCategory(p){const v=norm(p.variation);for(const [k,a] of Object.entries(ALIASES))if(a.includes(v))return k;return "pets";}
function visible(){const term=norm(document.querySelector("#admin-search")?.value);return records.filter(p=>getCategory(p)===category&&(!term||norm(p.name+" "+p.variation).includes(term))).sort((a,b)=>sort==="desc"?Number(b.price)-Number(a.price):Number(a.price)-Number(b.price));}
function btn(label,cls,fn){const b=el("button",cls,label);b.type="button";b.addEventListener("click",fn);return b;}
function setStatus(s){if(status)status.textContent=s;}
const panel=el("section","bulk-manager"),heading=el("div","bulk-heading"),title=el("div");
title.append(el("p","eyebrow","FERRAMENTA DE ESTOQUE"),el("h2","","Edição em massa"));heading.append(title,btn("Atualizar","button-secondary",load));
const tabs=el("div","bulk-category-tabs"),controls=el("div","bulk-controls"),count=el("p","muted","Carregando..."),list=el("div","bulk-list");
const selectVisible=btn("Selecionar todos os visíveis","button-secondary",()=>{const rows=visible();if(rows.length&&rows.every(p=>selected.has(p.id)))rows.forEach(p=>selected.delete(p.id));else rows.forEach(p=>selected.add(p.id));render();});
const sortButton=btn("Maior preço ↓","button-secondary",()=>{sort=sort==="desc"?"asc":"desc";sortButton.textContent=sort==="desc"?"Maior preço ↓":"Menor preço ↑";render();});
const editButton=btn("Editar selecionados","",openEditor);editButton.disabled=true;
for(const [value,label] of CATEGORIES)tabs.append(btn(label,"bulk-category"+(value===category?" active":""),()=>{category=value;renderTabs();render();}));
function renderTabs(){[...tabs.children].forEach((b,i)=>b.classList.toggle("active",CATEGORIES[i][0]===category));}
controls.append(count,sortButton,selectVisible);panel.append(heading,tabs,controls,list,editButton);
const toggle=btn("✎ Edição em massa","button-secondary",()=>{panel.hidden=!panel.hidden;if(!panel.hidden){load();panel.scrollIntoView({behavior:"smooth",block:"start"});}});
root.querySelector(".toolbar")?.append(toggle);grid.before(panel);panel.hidden=true;
function render(){
 const rows=visible();list.replaceChildren();count.textContent=rows.length+" item(ns) nesta categoria";
 selectVisible.textContent=rows.length&&rows.every(p=>selected.has(p.id))?"Desmarcar todos os visíveis":"Selecionar todos os visíveis";
 for(const pet of rows){const row=el("label","bulk-row"),check=document.createElement("input");check.type="checkbox";check.checked=selected.has(pet.id);check.addEventListener("change",()=>{check.checked?selected.add(pet.id):selected.delete(pet.id);render();});const img=el("img","bulk-thumb");img.src=pet.image_url||"";img.alt="";img.loading="lazy";if(!pet.image_url)img.hidden=true;img.addEventListener("error",()=>img.hidden=true);const details=el("span","bulk-details");details.append(el("strong","",pet.name),el("small","",(pet.variation||"Normal")+" · "+money(pet.price)+" · Estoque "+pet.quantity));row.append(check,img,details);list.append(row);}
 editButton.disabled=selected.size===0;editButton.textContent=selected.size?"Editar "+selected.size+" selecionado(s)":"Editar selecionados";
}
function openEditor(){
 const chosen=records.filter(p=>selected.has(p.id));if(!chosen.length)return;
 const overlay=el("div","editor-overlay");overlay.id="bulk-editor";const box=el("section","editor-panel bulk-editor-panel");box.setAttribute("role","dialog");box.setAttribute("aria-modal","true");
 box.append(el("p","eyebrow","EDIÇÃO EM MASSA"),el("h2","",chosen.length+" item(ns) selecionado(s)"));
 const shared=el("div","bulk-shared-price"),sharedLabel=el("label","","Aplicar o mesmo preço a todos"),sharedInput=document.createElement("input");sharedInput.inputMode="decimal";sharedInput.placeholder="Ex.: 25,90";sharedLabel.append(sharedInput);
 const sharedHint=el("small","muted","Você também pode editar o preço de cada item individualmente.");
 const apply=btn("Aplicar preço em todos","button-secondary",()=>{const v=Number(sharedInput.value.trim().replace(",","."));if(!sharedInput.value.trim()||!Number.isFinite(v)||v<0){sharedHint.textContent="Digite um preço válido.";return;}chosen.forEach(p=>{const f=box.querySelector('[data-price-id="'+p.id+'"]');if(f)f.value=v.toFixed(2).replace(".",",");});sharedHint.textContent="Preço aplicado. Confira os valores antes de salvar.";});
 shared.append(sharedLabel,apply,sharedHint);box.append(shared);
 const form=document.createElement("form");form.className="bulk-edit-form";
 for(const pet of chosen){const item=el("article","bulk-edit-item"),top=el("div","bulk-edit-top"),image=el("img","bulk-thumb");image.src=pet.image_url||"";image.alt="";if(!pet.image_url)image.hidden=true;top.append(image,el("strong","",pet.name));item.append(top);const fields=el("div","bulk-edit-fields");
  for(const [labelText,key,value] of [["Nome","name",pet.name],["Variação","variation",pet.variation||"Normal"],["Preço (R$)","price",String(pet.price).replace(".",",")]]){const label=el("label","",labelText),input=document.createElement("input");input.value=value;input.required=true;input.dataset[key+"Id"]=pet.id;input.name=key+"_"+pet.id;if(key==="price")input.inputMode="decimal";label.append(input);fields.append(label);}
  item.append(fields);form.append(item);
 }
 const actions=el("div","editor-actions"),cancel=btn("Voltar","button-secondary",()=>overlay.remove()),save=el("button","","Salvar alterações");save.type="submit";actions.append(cancel,save);form.append(actions);
 const hint=el("p","muted","As alterações ficam como rascunho. Para atualizar a loja, use Salvar e publicar.");
 form.addEventListener("submit",async e=>{e.preventDefault();if(loading)return;const updates=[];
  for(const pet of chosen){const name=form.querySelector('[data-name-id="'+pet.id+'"]').value.trim(),variation=form.querySelector('[data-variation-id="'+pet.id+'"]').value.trim()||"Normal",price=Number(form.querySelector('[data-price-id="'+pet.id+'"]').value.trim().replace(/\s/g,"").replace(",","."));if(!name||!Number.isFinite(price)||price<0){hint.textContent="Confira os nomes e preços. Nada foi salvo.";return;}updates.push({pet,name,variation,price});}
  loading=true;save.disabled=true;save.textContent="Salvando...";
  try{for(const x of updates){const {error}=await supabase.from("pets").update({name:x.name,variation:x.variation,price:x.price}).eq("id",x.pet.id);if(error)throw new Error(x.pet.name+": "+error.message);}overlay.remove();selected.clear();await load();setStatus("Edição em massa salva como rascunho. Clique em Salvar e publicar para atualizar o catálogo.");}
  catch(error){hint.textContent="Falha ao salvar: "+error.message;save.disabled=false;save.textContent="Tentar novamente";}finally{loading=false;}
 });
 box.append(form,hint);overlay.append(box);overlay.addEventListener("click",e=>{if(e.target===overlay)overlay.remove();});document.body.append(overlay);
}
async function load(){if(loading)return;loading=true;count.textContent="Carregando inventário...";try{const {data,error}=await supabase.from("pets").select("*").eq("archived",false).order("name");if(error)throw error;records=data||[];selected=new Set([...selected].filter(id=>records.some(p=>p.id===id)));render();}catch(error){count.textContent="Não foi possível carregar: "+error.message;}finally{loading=false;}}
document.querySelector("#admin-search")?.addEventListener("input",render);
supabase.auth.getSession().then(async({data})=>{const user=data?.session?.user;if(user){const {data:admin}=await supabase.from("admin_users").select("user_id").eq("user_id",user.id).maybeSingle();if(admin)load();}});
supabase.auth.onAuthStateChange((_event,session)=>{if(session?.user)load();else{records=[];selected.clear();render();}});
