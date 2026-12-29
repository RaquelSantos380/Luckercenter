import { supabase, isSupabaseConfigured } from "./supabaseClient.js";
import { EMAILJS_SERVICE_ID, EMAILJS_ORDER_TEMPLATE_ID } from "./config.js";
let cropperInstance=null;

const loginView=document.querySelector("#login-view"), dashboardView=document.querySelector("#dashboard-view");
const form=document.querySelector("#login-form"), message=document.querySelector("#login-message");
const status=document.querySelector("#admin-status"), logoutButton=document.querySelector("#logout-button");
const grid=document.querySelector("#admin-pet-grid"), search=document.querySelector("#admin-search");
const addButton=document.querySelector("#add-pet-button"), publishButton=document.querySelector("#publish-button");
const inventoryView=document.querySelector("#inventory-view"), ordersView=document.querySelector("#orders-view");
const ordersList=document.querySelector("#admin-orders-list"), ordersStatus=document.querySelector("#orders-status");
const awayToggle=document.querySelector("#away-toggle");
const gameToggle=document.querySelector("#game-toggle");
let sellerAbsent=false,sellerReturnAt=null,sellerInGame=false;
let currentUser=null, pets=[], adminFunctionResult=null, showingOrderHistory=false;

function showLogin(text=""){dashboardView.hidden=true;loginView.hidden=false;message.textContent=text;}
function showDashboard(){loginView.hidden=true;dashboardView.hidden=false;status.textContent="Conectado. Verificação da função de administrador: "+(adminFunctionResult===null?"não disponível":String(adminFunctionResult))+". Alterações salvas como rascunho só aparecem no catálogo depois da publicação.";}
async function verifyAdmin(user){
 const {data,error}=await supabase.from("admin_users").select("user_id").eq("user_id",user.id).maybeSingle();
 if(error)throw error;
 const {data:fnResult,error:fnError}=await supabase.rpc("is_raky_admin");
 adminFunctionResult=fnError?"erro: "+fnError.message:Boolean(fnResult);
 return Boolean(data);
}
async function enterIfAdmin(user){
 if(!await verifyAdmin(user)){await supabase.auth.signOut();showLogin("Sua conta não está autorizada como administradora.");return false;}
 currentUser=user;showDashboard();await loadPets();await loadSellerPresence();return true;
}
function node(tag,cls="",value=""){const n=document.createElement(tag);if(cls)n.className=cls;if(value)n.textContent=value;return n;}
function brl(v){return new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(v||0));}
const ELVEBREDD_API="https://elvebredd-value-api.vercel.app";
const ELVEBREDD_BACKUP="https://raw.githubusercontent.com/Ricky-Koe-1776/elvebredd-value-api/main/data/values.json";
let elvebreddCache=null;
async function getElvebreddPets(){
 if(!elvebreddCache)elvebreddCache=(async()=>{
  try{const r=await fetch(ELVEBREDD_API+"/api/pets");if(!r.ok)throw new Error("API HTTP "+r.status);const d=await r.json();const list=Array.isArray(d)?d:d.items;if(!Array.isArray(list))throw new Error("Resposta inválida");return list;}
  catch(apiError){const r=await fetch(ELVEBREDD_BACKUP,{cache:"no-store"});if(!r.ok)throw new Error("Elvebredd indisponível: "+apiError.message);const d=await r.json();if(!Array.isArray(d.items))throw new Error("Backup Elvebredd inválido");return d.items;}
 })().catch(error=>{elvebreddCache=null;throw error;});
 return elvebreddCache;
}
function normalizeElveName(v){return String(v||"").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase().replace(/[^a-z0-9 ]/g,"").replace(/\\s+/g," ").trim();}
function elveVariation(v){
 const c=String(v||"").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toUpperCase().replace(/[^A-Z]/g,"");
 let age="default",potion="nopotion";
 if(/^(MFR|MR|MF|M)$/.test(c))age="mega";else if(/^(NFR|NR|NF|N)$/.test(c))age="neon";
 if(c==="MFR"||c==="NFR"||c==="FR")potion="fly_ride";else if(c==="MR"||c==="NR"||c==="R")potion="ride";else if(c==="MF"||c==="NF"||c==="F")potion="fly";
 if(!["MFR","MR","MF","M","NFR","NR","NF","N","FR","R","F"].includes(c)){
  const fly=/FLY|VOADOR|VOADORA/.test(c),ride=/RIDE|MONTAVEL/.test(c);
  potion=fly&&ride?"fly_ride":ride?"ride":fly?"fly":"nopotion";
  if(/MEGA/.test(c))age="mega";else if(/NEON/.test(c))age="neon";
 }
 return {age,potion};
}
function calculateElvePrice(pet,variation){
 const x=elveVariation(variation),values=pet?.values||{};
 const rawValue=values?.[x.age]?.[x.potion]??(x.potion==="nopotion"?(values?.[x.age]?.base??pet?.value):null);
 const raw=Number(rawValue);if(!Number.isFinite(raw)||raw<=0)return null;
 const rate=raw<40?.60:raw<100?.45:raw<200?.35:raw<400?.30:raw<600?.25:raw<1000?.20:.15;
 return {raw,rate,price:Math.round(raw*(1+rate)*100)/100};
}
async function loadSellerPresence(){
 const {data,error}=await supabase.from("shop_settings").select("seller_absent,seller_return_at,seller_in_game").eq("id",1).maybeSingle();
 if(error){status.textContent="Não foi possível carregar o horário de retorno: "+error.message;return;}
 sellerAbsent=Boolean(data?.seller_absent);
 sellerReturnAt=data?.seller_return_at||null;
 sellerInGame=Boolean(data?.seller_in_game);
 if(sellerAbsent&&sellerReturnAt&&Date.parse(sellerReturnAt)<=Date.now()){
  const {error:resetError}=await supabase.from("shop_settings").update({seller_absent:false,seller_return_at:null,updated_at:new Date().toISOString()}).eq("id",1);
  if(resetError){status.textContent="O horário de retorno chegou, mas não foi possível atualizar o status: "+resetError.message;return;}
  sellerAbsent=false;sellerReturnAt=null;
 }
 updateAwayButton();updateGameButton();
}
function updateAwayButton(){
 if(!awayToggle)return;
 awayToggle.classList.toggle("is-away",sellerAbsent);
 awayToggle.setAttribute("aria-pressed",String(sellerAbsent));
 awayToggle.title=sellerAbsent?"Encerrar indisponibilidade":"Definir horário de retorno da loja";
 awayToggle.setAttribute("aria-label",awayToggle.title);
 awayToggle.textContent="🌙";
}
function updateGameButton(){
 if(!gameToggle)return;
 gameToggle.classList.toggle("is-active",sellerInGame);
 gameToggle.setAttribute("aria-pressed",String(sellerInGame));
 gameToggle.title=sellerInGame?"Desativar aviso de que estou disponível no jogo":"Avisar que estou disponível dentro do jogo";
 gameToggle.setAttribute("aria-label",gameToggle.title);
 gameToggle.textContent="🎮";
}
async function toggleGamePresence(){
 if(!currentUser||!gameToggle)return;
 gameToggle.disabled=true;
 try{
  const next=!sellerInGame;
  const values={id:1,seller_in_game:next,updated_at:new Date().toISOString()};
  if(next){values.seller_absent=false;values.seller_return_at=null;}
  const {error}=await supabase.from("shop_settings").upsert(values,{onConflict:"id"});
  if(error)throw error;
  if(next){sellerAbsent=false;sellerReturnAt=null;}
  sellerInGame=next;updateAwayButton();updateGameButton();
  status.textContent=next?"Aviso ativado: as clientes verão que você está disponível dentro do jogo!":"Aviso de disponibilidade no jogo desativado.";
 }catch(error){status.textContent="Não foi possível alterar o aviso do jogo: "+error.message;}
 finally{gameToggle.disabled=false;}
}
function localTimeValue(date){
 const d=new Date(date);
 return String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");
}
function openAwaySchedule(){
 const overlay=node("div","away-schedule-overlay");
 const panel=node("section","away-schedule-panel");
 panel.setAttribute("role","dialog");panel.setAttribute("aria-modal","true");
 panel.append(node("p","eyebrow","DISPONIBILIDADE DA LOJA"),node("h2","","Definir horário de retorno"));
 const description=node("p","muted","Escolha quando a loja voltará a funcionar normalmente. Até lá, os clientes poderão realizar pedidos.");
 const formEl=document.createElement("form");formEl.className="away-schedule-form";
 const label=node("label","","A loja volta a funcionar às");
 const time=document.createElement("input");time.type="time";time.required=true;
 const suggested=new Date(Date.now()+60*60*1000);time.value=localTimeValue(suggested);
 label.append(time);
 const note=node("p","muted","Se o horário escolhido já tiver passado hoje, o retorno será programado para amanhã.");
 const actions=node("div","editor-actions");
 const cancel=node("button","button-secondary","Cancelar");cancel.type="button";
 const activate=node("button","","Ativar aviso");activate.type="submit";
 actions.append(cancel,activate);formEl.append(label,note,actions);
 cancel.addEventListener("click",()=>overlay.remove());
 formEl.addEventListener("submit",async e=>{
  e.preventDefault();if(!time.value)return;
  const [hours,minutes]=time.value.split(":").map(Number);
  const returnDate=new Date();returnDate.setHours(hours,minutes,0,0);
  if(returnDate.getTime()<=Date.now())returnDate.setDate(returnDate.getDate()+1);
  activate.disabled=true;activate.textContent="Salvando...";
  try{
   const {error}=await supabase.from("shop_settings").upsert({id:1,seller_absent:true,seller_return_at:returnDate.toISOString(),seller_in_game:false,updated_at:new Date().toISOString()},{onConflict:"id"});
   if(error)throw error;
   sellerAbsent=true;sellerReturnAt=returnDate.toISOString();sellerInGame=false;updateAwayButton();updateGameButton();overlay.remove();
   status.textContent="Aviso ativado. A loja voltará a funcionar às "+time.value+". Os clientes continuam podendo fazer pedidos.";
  }catch(error){note.textContent="Não foi possível ativar o aviso: "+error.message;activate.disabled=false;activate.textContent="Tentar novamente";}
 });
 panel.append(description,formEl);overlay.append(panel);
 overlay.addEventListener("click",e=>{if(e.target===overlay)overlay.remove();});
 document.body.append(overlay);time.focus();
}
async function toggleSellerPresence(){
 if(!currentUser||!awayToggle)return;
 awayToggle.disabled=true;
 try{
  if(sellerAbsent){
   const {error}=await supabase.from("shop_settings").upsert({id:1,seller_absent:false,seller_return_at:null,updated_at:new Date().toISOString()},{onConflict:"id"});
   if(error)throw error;
   sellerAbsent=false;sellerReturnAt=null;updateAwayButton();
   status.textContent="Loja disponível novamente. O aviso foi retirado do catálogo.";
  }else{
   openAwaySchedule();
  }
 }catch(error){status.textContent="Não foi possível alterar a disponibilidade: "+error.message;}
 finally{awayToggle.disabled=false;}
}
async function loadPets(){
 status.textContent="Carregando inventário...";
 const {data,error}=await supabase.from("pets").select("*").eq("archived",false).order("name");
 if(error){status.textContent="Erro ao carregar: "+error.message;return;}
 pets=data||[];renderPets();
 status.textContent=pets.length?pets.length+" pet(s) no inventário.":"Inventário vazio. Adicione seu primeiro pet.";
}
function renderPets(){
 const term=search.value.trim().toLocaleLowerCase("pt-BR");
 const rows=pets.filter(p=>(p.name+" "+p.variation).toLocaleLowerCase("pt-BR").includes(term));
 grid.replaceChildren();
 if(!rows.length){grid.append(node("div","notice",pets.length?"Nenhum pet encontrado.":"Seu inventário está vazio. Toque em Adicionar pet para começar."));return;}
 for(const pet of rows){
  const card=node("article","admin-pet-card"), info=node("div","admin-pet-info");
  const img=node("img","admin-pet-image");img.alt=pet.name;img.src=pet.image_url||"";if(!pet.image_url)img.hidden=true;
  img.addEventListener("error",()=>img.hidden=true);
  info.append(node("h2","",pet.name),node("p","muted",pet.variation||"Normal"),node("p","admin-pet-details",brl(pet.price)+" · Estoque: "+pet.quantity),node("span",Number(pet.quantity)>0?"stock-ok":"stock-empty",Number(pet.quantity)>0?"Disponível":"Esgotado"));
  const actions=node("div","admin-pet-actions");
  const edit=node("button","button-secondary","Editar");edit.type="button";edit.addEventListener("click",()=>openEditor(pet));
  const remove=node("button","delete-pet-button","×");remove.type="button";remove.title="Excluir pet vendido";remove.setAttribute("aria-label","Excluir "+pet.name);
  remove.addEventListener("click",async()=>{
   if(!confirm("Excluir "+pet.name+" do inventário? Ele deixará de aparecer no catálogo."))return;
   remove.disabled=true;remove.textContent="…";
   const {error}=await supabase.from("pets").update({archived:true,quantity:0}).eq("id",pet.id);
   if(error){status.textContent="Não foi possível excluir: "+error.message;remove.disabled=false;remove.textContent="×";return;}
   pets=pets.filter(item=>item.id!==pet.id);renderPets();status.textContent=pet.name+" removido do inventário. Toque em Salvar e publicar para atualizar o catálogo.";
  });
  actions.append(edit,remove);info.append(actions);
  card.append(img,info);grid.append(card);
 }
}
function closeEditor(){document.querySelector("#pet-editor")?.remove();}
function addField(formEl,labelText,name,value,type="text"){
 const label=node("label","",labelText),input=document.createElement("input");
 input.name=name;input.type=type;input.value=value;input.required=!["variation"].includes(name);
 if(name==="name")input.maxLength=100;
 if(name==="variation")input.maxLength=20;
 if(name==="price")input.inputMode="decimal";
 if(name==="quantity"){input.min="0";input.step="1";}
 label.append(input);formEl.append(label);return input;
}
function openEditor(pet=null, initialFile=null){
 closeEditor();
 const overlay=node("div","editor-overlay");overlay.id="pet-editor";
 const panel=node("section","editor-panel");panel.setAttribute("role","dialog");panel.setAttribute("aria-modal","true");
 panel.append(node("p","eyebrow","INVENTÁRIO"),node("h2","",pet?"Editar pet":"Adicionar pet"));
 const editor=document.createElement("form");editor.className="pet-editor-form";
 const imageLabel=node("label","","Foto do pet"),file=document.createElement("input");file.type="file";file.accept="image/*";imageLabel.append(file);editor.append(imageLabel);
 const preview=node("img","editor-preview");preview.alt="Prévia da foto";preview.hidden=true;
 if(pet?.image_url){preview.src=pet.image_url;preview.hidden=false;}editor.append(preview);
 let croppedBlob=null,selectedFile=initialFile;
 const details=node("div","pet-editor-details");
 const name=addField(details,"Nome do pet","name",pet?.name||"");
 const variation=addField(details,"Variação (T aparece na categoria Outros)","variation",pet?.variation==="Normal"?"":(pet?.variation||""));variation.placeholder="Ex.: NFR, MFR, FR, T...";
 const price=addField(details,"Preço em reais (ex.: 38,99)","price",pet?String(pet.price).replace(".",","):"");
 const quantity=addField(details,"Quantidade em estoque","quantity",pet?String(pet.quantity):"1","number");
 const priceHint=node("small","muted","Digite o nome do pet para calcular o preço pelo Elvebredd automaticamente.");
 priceHint.style.gridColumn="1/-1";details.append(priceHint);
 let priceRequest=0;
 async function refreshElvePrice(){
  const request=++priceRequest,nm=name.value.trim();
  if(!nm){priceHint.textContent="Digite o nome do pet para calcular o preço pelo Elvebredd automaticamente.";return;}
  priceHint.textContent="Consultando Elvebredd...";
  try{
   const list=await getElvebreddPets();if(request!==priceRequest)return;
   const match=list.find(p=>normalizeElveName(p.name)===normalizeElveName(nm));
   if(!match){price.value="";priceHint.textContent="Pet não encontrado pelo nome informado no Elvebredd. Confira a escrita.";return;}
   const result=calculateElvePrice(match,variation.value);
   if(!result){price.value="";priceHint.textContent="Pet encontrado, mas não há valor Elvebredd para essa variação.";return;}
   price.value=result.price.toFixed(2).replace(".",",");
   priceHint.textContent="✓ Elvebredd "+brl(result.raw)+" + "+Math.round(result.rate*100)+"% = "+brl(result.price);
  }catch(error){priceHint.textContent="Não foi possível consultar o Elvebredd: "+error.message;}
 }
 name.addEventListener("input",refreshElvePrice);
 name.addEventListener("change",refreshElvePrice);
 variation.addEventListener("input",refreshElvePrice);
 variation.addEventListener("change",refreshElvePrice);
 if(pet){priceHint.textContent="Altere o nome ou a variação para recalcular automaticamente pelo Elvebredd."; }
 if(!pet)details.hidden=true;
 const cropButton=node("button","button-secondary","Cortar foto");cropButton.type="button";cropButton.disabled=true;editor.append(cropButton);
 const hint=node("p","muted",pet?"A foto atual será mantida se você não escolher outra.":"Primeiro selecione e recorte a foto. Depois preencha os dados do pet.");
 file.addEventListener("change",()=>{
  cropButton.disabled=true;croppedBlob=null;
  const selected=file.files?.[0];if(!selected)return;selectedFile=selected;
  if(!selected.type.startsWith("image/")){hint.textContent="Escolha um arquivo de imagem.";file.value="";return;}
  const reader=new FileReader();
  reader.onload=()=>{preview.src=reader.result;preview.hidden=false;cropButton.disabled=false;details.hidden=false;hint.textContent="Foto carregada! Você já pode salvar ou, se quiser, cortar a imagem."};
  reader.readAsDataURL(selected);
 });
 cropButton.addEventListener("click",()=>{
  if(!preview.src)return;
  document.querySelector("#crop-editor")?.remove();
  const cropOverlay=node("div","editor-overlay");cropOverlay.id="crop-editor";
  const cropPanel=node("section","editor-panel crop-panel");cropPanel.append(node("h2","","Cortar foto do pet"));
  const cropImage=node("img","crop-image");cropImage.src=preview.src;cropPanel.append(cropImage);
  const cropActions=node("div","editor-actions"),cancelCrop=node("button","button-secondary","Cancelar"),okCrop=node("button","","OK · Usar foto");
  cancelCrop.type="button";okCrop.type="button";cropActions.append(cancelCrop,okCrop);cropPanel.append(cropActions);cropOverlay.append(cropPanel);document.body.append(cropOverlay);
  const clean=()=>{if(cropperInstance){cropperInstance.destroy();cropperInstance=null;}cropOverlay.remove();};
  cancelCrop.addEventListener("click",clean);
  cropperInstance=new window.Cropper(cropImage,{viewMode:1,dragMode:"move",aspectRatio:1,autoCropArea:.9,responsive:true,background:false});
  okCrop.addEventListener("click",()=>{okCrop.disabled=true;cropperInstance.getCroppedCanvas({width:700,height:700,imageSmoothingQuality:"high"}).toBlob(blob=>{if(!blob){hint.textContent="Não foi possível cortar a foto.";okCrop.disabled=false;return;}croppedBlob=blob;preview.src=URL.createObjectURL(blob);hint.textContent="Corte confirmado! Agora preencha os dados do pet.";details.hidden=false;clean();},"image/jpeg",.9);});
 });
 if(initialFile){const reader=new FileReader();reader.onload=()=>{preview.src=reader.result;preview.hidden=false;cropButton.disabled=false;hint.textContent="Foto selecionada! Você já pode salvar ou, se quiser, cortar a imagem.";details.hidden=false;};reader.readAsDataURL(initialFile);}
 const actions=node("div","editor-actions"),cancel=node("button","button-secondary","Cancelar"),save=node("button","","Salvar rascunho");
 cancel.type="button";save.type="submit";cancel.addEventListener("click",closeEditor);actions.append(cancel,save);editor.append(details,hint,actions);
 editor.addEventListener("submit",async e=>{
  e.preventDefault();
  const nm=name.value.trim(),vr=variation.value.trim()||"Normal";
  const pr=Number(price.value.trim().replace(/\s/g,"").replace(",","."));
  const qt=Number(quantity.value);
  if(!nm||!Number.isFinite(pr)||pr<0||!Number.isInteger(qt)||qt<0){hint.textContent="Confira nome, preço e quantidade. Use preço válido e quantidade inteira a partir de zero.";return;}
  save.disabled=true;cancel.disabled=true;hint.textContent="Salvando rascunho...";
  try{
   let image_path=pet?.image_path||null,image_url=pet?.image_url||null;
   if(selectedFile){
    if(!pet&&!selectedFile)throw new Error("Selecione uma foto para continuar.");
    const f=croppedBlob?new File([croppedBlob],"pet-cortado.jpg",{type:"image/jpeg"}):selectedFile;if(!f.type.startsWith("image/"))throw new Error("Selecione um arquivo de imagem.");
    const ext=(f.name.split(".").pop()||"jpg").toLowerCase().replace(/[^a-z0-9]/g,"")||"jpg";
    image_path=currentUser.id+"/"+crypto.randomUUID()+"."+ext;
    const {error:upErr}=await supabase.storage.from("pet-images").upload(image_path,f,{upsert:false,contentType:f.type});
    if(upErr)throw upErr;
    image_url=supabase.storage.from("pet-images").getPublicUrl(image_path).data.publicUrl;
   }
   const record={name:nm,variation:vr||"Normal",price:pr,quantity:qt,image_path,image_url,archived:false};
   const result=pet?await supabase.from("pets").update(record).eq("id",pet.id):await supabase.from("pets").insert({...record,created_by:currentUser.id});
   if(result.error)throw result.error;
   closeEditor();await loadPets();status.textContent="Rascunho salvo! O catálogo público ainda não mudou.";
  }catch(err){hint.textContent="Erro ao salvar: "+err.message;save.disabled=false;cancel.disabled=false;}
 });
 panel.append(editor);overlay.append(panel);overlay.addEventListener("click",e=>{if(e.target===overlay)closeEditor();});
 document.body.append(overlay);name.focus();
}

const orderLabels={received:"Em verificação",awaiting_payment:"Pagamento em verificação",paid:"Pagamento confirmado",preparing:"Troca no jogo em preparação",delivered:"Pet entregue",cancelled:"Pedido cancelado"};
function showInventory(){inventoryView.hidden=false;ordersView.hidden=true;}
async function showOrders(){inventoryView.hidden=true;ordersView.hidden=false;showingOrderHistory=false;const b=document.querySelector('#admin-history-button');b.classList.remove('active');b.setAttribute('aria-pressed','false');await loadOrders();}
async function notifyBuyerByEmail(order,messageText){
 if(!order?.customer_email||!window.emailjs)return;
 try{await window.emailjs.send(EMAILJS_SERVICE_ID,EMAILJS_ORDER_TEMPLATE_ID,{
  to_email:order.customer_email,order_code:order.order_code||order.id,order_id:order.id,
  customer_name:order.customer_name||"Cliente",customer_email:order.customer_email,
  roblox_nick:order.roblox_nick||"",order_items:"Acesse o site Luckercenter para ver os detalhes da sua encomenda.",
  pet_name:order.pet_name||"Sua encomenda",pet_variation:order.pet_variation||"",
  pet_price:brl(order.pet_price),order_total:brl(order.pet_price),
  order_date:new Date().toLocaleString("pt-BR"),message:messageText
 });}catch(error){console.warn("Aviso por e-mail à cliente não enviado:",error);}
}
function localDateTimeValue(date){const d=new Date(date);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")+"T"+String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");}
function buildAdminConversation(order,messages){
 const wrap=node("div","order-chat-wrap admin-order-chat-wrap");
 const toggle=node("button","order-chat-toggle","💬");toggle.type="button";toggle.title="Abrir conversa com a cliente";toggle.setAttribute("aria-label","Abrir conversa com a cliente");
 const section=node("section","order-conversation admin-order-conversation");section.hidden=true;
 const heading=node("div","order-chat-heading");heading.append(node("strong","","Conversa com a cliente"));
 const close=node("button","order-chat-close","Fechar");close.type="button";close.addEventListener("click",()=>{section.hidden=true;toggle.setAttribute("aria-expanded","false");});heading.append(close);section.append(heading);
 const list=node("div","order-message-list");
 for(const item of messages||[]){const bubble=node("article","order-message "+(item.sender_role==="seller"?"from-seller":"from-customer"));bubble.append(node("span","order-message-author",item.sender_role==="seller"?"Você · Vendedor":"Cliente"),node("p","",item.message));if(item.delivery_start&&item.delivery_end)bubble.append(node("small","order-message-window","🕒 "+new Date(item.delivery_start).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})+" – "+new Date(item.delivery_end).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})));bubble.append(node("time","order-message-date",new Date(item.created_at).toLocaleString("pt-BR")));list.append(bubble);}
 if(!(messages||[]).length)list.append(node("p","order-conversation-empty","Nenhuma mensagem ainda. Você pode iniciar a conversa."));section.append(list);
 if(order.status!=="delivered"&&order.status!=="cancelled"){
  const formEl=document.createElement("form");formEl.className="order-message-form admin-message-form";
  const availability=node("div","chat-availability");availability.append(node("span","chat-mini-label","Avisar que estará disponível:"));
  const choices=[["Agora",0,1],["Manhã",9,12],["Tarde",12,18],["Noite",18,22],["Amanhã",9,12]];
  for(const [label,hour,endHour] of choices){const chip=node("button","chat-chip chat-time-chip",label);chip.type="button";chip.addEventListener("click",async()=>{
   const from=new Date();if(label!=="Agora"){if(label==="Amanhã")from.setDate(from.getDate()+1);else if(from.getHours()>=endHour)from.setDate(from.getDate()+1);from.setHours(hour,0,0,0);}
   const to=new Date(from);to.setHours(label==="Agora"?to.getHours()+1:endHour,label==="Agora"?to.getMinutes():0,0,0);
   const body=label==="Agora"?"Estou disponível agora para realizar a entrega do seu pedido! O Join está aberto. 🍷":"Estarei disponível para realizar a entrega no período da "+(label==="Manhã"?"manhã":label==="Tarde"?"tarde":label==="Noite"?"noite":"manhã de amanhã")+". 🍷";
   chip.disabled=true;const {error}=await supabase.from("order_messages").insert({order_id:order.id,sender_role:"seller",sender_id:currentUser.id,message:body,delivery_start:from.toISOString(),delivery_end:to.toISOString()});
   if(error){ordersStatus.textContent="Não foi possível enviar: "+error.message;chip.disabled=false;return;}await notifyBuyerByEmail(order,"A vendedor enviou uma mensagem sobre sua encomenda. Entre no site Luckercenter para ler e responder.");await loadOrders();
  });availability.append(chip);}
  const message=document.createElement("textarea");message.rows=2;message.maxLength=2000;message.placeholder="Escreva uma mensagem...";
  const send=node("button","","Enviar");send.type="submit";formEl.append(availability,message,send);
  formEl.addEventListener("submit",async e=>{e.preventDefault();const body=message.value.trim();if(!body)return;send.disabled=true;send.textContent="Enviando...";const {error}=await supabase.from("order_messages").insert({order_id:order.id,sender_role:"seller",sender_id:currentUser.id,message:body});if(error){ordersStatus.textContent="Não foi possível enviar: "+error.message;send.disabled=false;send.textContent="Enviar";return;}await notifyBuyerByEmail(order,"A vendedor enviou uma mensagem sobre sua encomenda: "+body+" Entre no site Luckercenter para responder.");await loadOrders();});
  section.append(formEl);
 }
 toggle.addEventListener("click",()=>{section.hidden=!section.hidden;toggle.setAttribute("aria-expanded",String(!section.hidden));});wrap.append(toggle,section);return wrap;
}
async function loadOrders(){
 ordersStatus.textContent=showingOrderHistory?"Carregando histórico...":"Carregando pedidos...";ordersList.replaceChildren();
 const {data,error}=await supabase.from("orders").select("*").order("created_at",{ascending:false});
 if(error){ordersStatus.textContent="Não foi possível carregar: "+error.message;return;}
 const completedStatuses=["delivered","cancelled"];
 const visibleOrders=(data||[]).filter(order=>showingOrderHistory?completedStatuses.includes(order.status):!completedStatuses.includes(order.status));
 if(!visibleOrders.length){ordersStatus.textContent=showingOrderHistory?"Seu histórico está vazio por enquanto.":(data?.length?"Nenhum pedido em andamento. Os pedidos finalizados ficam em Histórico.":"Ainda não há pedidos registrados. Quando os clientes fizerem pedidos, eles aparecerão aqui.");return;}
 const orderIds=visibleOrders.map(order=>order.id);
 const {data:itemRows,error:itemError}=await supabase.from("order_items").select("*").in("order_id",orderIds);
 if(itemError){ordersStatus.textContent="Não foi possível carregar os itens: "+itemError.message;return;}
 const itemsByOrder={};
 for(const item of itemRows||[])(itemsByOrder[item.order_id] ||= []).push(item);
 const {data:messageRows,error:messageError}=await supabase.from("order_messages").select("*").in("order_id",orderIds).order("created_at",{ascending:true});
 if(messageError){ordersStatus.textContent="Não foi possível carregar as conversas: "+messageError.message;return;}
 const messagesByOrder={};
 for(const item of messageRows||[])(messagesByOrder[item.order_id] ||= []).push(item);
 const petIds=[...new Set((itemRows||[]).map(item=>item.pet_id).concat(visibleOrders.map(order=>order.pet_id)).filter(Boolean))];
 const petImages={};
 if(petIds.length){
  const {data:petRows}=await supabase.from("pets").select("id,image_url").in("id",petIds);
  for(const pet of petRows||[])petImages[pet.id]=pet.image_url;
 }
 ordersStatus.textContent=visibleOrders.length+(showingOrderHistory?" registro(s) no histórico.":" pedido(s) em andamento.");
 for(const order of visibleOrders){
  const card=node("article","admin-order-card"+(order.status==="delivered"?" order-completed":order.status==="cancelled"?" order-cancelled":"")),top=node("div","order-top");
  top.append(node("strong","",order.order_code),node("span","order-date",new Date(order.created_at).toLocaleString("pt-BR")));
  const buyer=node("p","muted","Cliente: "+(order.customer_name||"Não informado")+" · Roblox: "+(order.roblox_nick||"Não informado")+" · "+(order.customer_email||"Sem e-mail"));
  const items=itemsByOrder[order.id]?.length?itemsByOrder[order.id]:[{
   pet_id:order.pet_id,pet_name:order.pet_name,pet_variation:order.pet_variation,
   unit_price:order.pet_price,quantity:1
  }];
  const itemList=node("div","admin-order-items");
  for(const item of items){
   const petHeading=node("div","admin-order-pet-heading");
   const petImage=node("img","admin-order-pet-image");petImage.alt="";petImage.loading="lazy";petImage.src=petImages[item.pet_id]||"";
   if(!petImages[item.pet_id])petImage.hidden=true;
   petImage.addEventListener("error",()=>{petImage.hidden=true;});
   const quantity=Number(item.quantity||1);
   const title=node("h3","",item.pet_name+" · "+(item.pet_variation||"Normal")+" × "+quantity);
   petHeading.append(petImage,title);
   const lineTotal=Number(item.unit_price)*quantity;
   const details=node("p","", "Unitário: "+brl(item.unit_price)+" · Subtotal: "+brl(lineTotal));
   itemList.append(petHeading,details);
  }
  const totalQuantity=items.reduce((sum,item)=>sum+Number(item.quantity||1),0);
  const total=node("p","admin-order-total","Quantidade: "+totalQuantity+" "+(totalQuantity===1?"item":"itens")+" · Total do pedido: "+brl(order.pet_price));
  const statusLabel=node("label","","Status do pedido");const select=document.createElement("select");
  for(const [value,label] of Object.entries(orderLabels)){const opt=document.createElement("option");opt.value=value;opt.textContent=label;select.append(opt);}
  select.value=order.status;
  select.addEventListener("change",async()=>{
   const nextStatus=select.value;select.disabled=true;let updateError=null;
   if(nextStatus==="delivered"&&order.status!=="delivered"){
    const {error}=await supabase.rpc("complete_order_delivery",{p_order_id:order.id});updateError=error;
   }else if(nextStatus==="cancelled"&&order.status!=="cancelled"){
    const {error}=await supabase.rpc("admin_cancel_public_order",{p_order_id:order.id});updateError=error;
   }else{
    const {error}=await supabase.from("orders").update({status:nextStatus}).eq("id",order.id);updateError=error;
   }
   select.disabled=false;
   if(updateError){ordersStatus.textContent="Erro ao atualizar status: "+updateError.message;select.value=order.status;}
   else{
    order.status=nextStatus;card.classList.toggle("order-completed",order.status==="delivered");
    ordersStatus.textContent=nextStatus==="delivered"?"Pedido entregue! As quantidades de todos os pets foram descontadas do estoque.":nextStatus==="cancelled"?"Pedido cancelado. O estoque foi devolvido.":"Status do pedido "+order.order_code+" atualizado.";
    await loadPets();await loadOrders();
   }
  });
  statusLabel.append(select);
  card.append(top,buyer,itemList,total);
   card.append(buildAdminConversation(order,messagesByOrder[order.id]||[]));
  if(order.customer_message)card.append(node("p","muted","Mensagem: "+order.customer_message));
  card.append(statusLabel);
  {
   const deleteButton=node("button","delete-order-button","Excluir do histórico");deleteButton.type="button";
   deleteButton.addEventListener("click",async()=>{
    if(!confirm("Excluir permanentemente o pedido "+order.order_code+" e todos os seus itens? Essa ação não poderá ser desfeita."))return;
    deleteButton.disabled=true;deleteButton.textContent="Excluindo...";
    const {error:deleteError}=await supabase.rpc("delete_order_history",{p_order_id:order.id});
    if(deleteError){ordersStatus.textContent="Não foi possível excluir o pedido: "+deleteError.message;deleteButton.disabled=false;deleteButton.textContent="Tentar novamente";return;}
    ordersStatus.textContent="Pedido "+order.order_code+" excluído do histórico.";
    await loadOrders();
   });
   card.append(deleteButton);
  }
  ordersList.append(card);
 }
}
async function publish(){
 publishButton.disabled=true;status.textContent="Publicando catálogo...";
 try{const {data,error}=await supabase.rpc("publish_changes");if(error)throw error;status.textContent="Catálogo publicado! Publicação: "+data;}
 catch(err){status.textContent="Falha ao publicar: "+err.message;}
 finally{publishButton.disabled=false;}
}
if(!isSupabaseConfigured){showLogin("Configure o Supabase em assets/js/config.js.");form.querySelector('button[type="submit"]').disabled=true;}
else{
 form.addEventListener("submit",async e=>{
  e.preventDefault();const email=document.querySelector("#email").value.trim(),password=document.querySelector("#password").value;
  const btn=form.querySelector('button[type="submit"]');btn.disabled=true;message.textContent="Entrando...";
  try{const {data,error}=await supabase.auth.signInWithPassword({email,password});if(error)throw error;await enterIfAdmin(data.user);}
  catch(err){message.textContent=err.message||"Não foi possível entrar.";}finally{btn.disabled=false;}
 });
 logoutButton.addEventListener("click",async()=>{await supabase.auth.signOut();currentUser=null;showLogin("Você saiu do painel.");});
 const {data:{session},error}=await supabase.auth.getSession();
 if(error)showLogin("Não foi possível verificar sua sessão.");
 else if(session?.user){try{await enterIfAdmin(session.user);}catch{await supabase.auth.signOut();showLogin("Não foi possível validar sua permissão.");}}
 else showLogin();
}
addButton.addEventListener("click",()=>{
 const picker=document.createElement("input");picker.type="file";picker.accept="image/*";picker.hidden=true;document.body.append(picker);
 picker.addEventListener("change",()=>{const selected=picker.files?.[0];picker.remove();if(selected)openEditor(null,selected);});
 picker.addEventListener("cancel",()=>picker.remove());
 picker.click();
});
publishButton.addEventListener("click",publish);
awayToggle?.addEventListener("click",toggleSellerPresence);
gameToggle?.addEventListener("click",toggleGamePresence);
window.setInterval(()=>{if(currentUser)loadSellerPresence();},30000);
search.addEventListener("input",renderPets);

document.querySelector("#show-inventory-button").addEventListener("click",showInventory);
document.querySelector("#show-orders-button").addEventListener("click",showOrders);
document.querySelector("#admin-history-button").addEventListener("click",()=>{inventoryView.hidden=true;ordersView.hidden=false;showingOrderHistory=!showingOrderHistory;const b=document.querySelector("#admin-history-button");b.textContent=showingOrderHistory?"◷ Histórico":"📦 Pedidos";b.classList.toggle("active",showingOrderHistory);b.setAttribute("aria-pressed",String(showingOrderHistory));loadOrders();});
document.querySelector("#refresh-orders-button").addEventListener("click",loadOrders);
