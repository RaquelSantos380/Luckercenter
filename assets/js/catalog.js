import { supabase, isSupabaseConfigured } from "./supabaseClient.js";
import { EMAILJS_PUBLIC_KEY, EMAILJS_SERVICE_ID, EMAILJS_ORDER_TEMPLATE_ID } from "./config.js";
const PIX_KEY=""; const WHATSAPP="5512988518977";

const grid = document.querySelector("#pet-grid");
const count = document.querySelector("#results-count");
const search = document.querySelector("#search-input");
const variation = document.querySelector("#variation-filter");
const sortToggle = document.querySelector("#sort-toggle");
let sortMode = "price-desc";
let pets = [];
let cart = [];
let signedInUser = null;
let guestOrderBar = null;
let claimingPendingOrders = false;
function getCheckoutRequestId(payload){
 const fingerprint=JSON.stringify(payload);
 try{
  const saved=JSON.parse(localStorage.getItem("raky_checkout_request")||"null");
  if(saved?.fingerprint===fingerprint&&saved?.id)return saved.id;
 }catch{}
 const id=crypto.randomUUID?crypto.randomUUID():("xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==="x"?r:(r&3|8)).toString(16);}));
 try{localStorage.setItem("raky_checkout_request",JSON.stringify({fingerprint,id}));}catch{}
 return id;
}
function clearCheckoutRequestId(id){
 try{const saved=JSON.parse(localStorage.getItem("raky_checkout_request")||"null");if(saved?.id===id)localStorage.removeItem("raky_checkout_request");}catch{}
}
function rememberPendingOrder(orderId){
 if(signedInUser)return;
 try{const ids=JSON.parse(localStorage.getItem("raky_pending_orders")||"[]");if(!ids.includes(orderId)){ids.push(orderId);localStorage.setItem("raky_pending_orders",JSON.stringify(ids));}}catch(error){console.warn("Não foi possível guardar o pedido para vincular à conta:",error);}
}
async function claimPendingOrders(user){
 if(!user||claimingPendingOrders)return;
 let ids=[];try{ids=JSON.parse(localStorage.getItem("raky_pending_orders")||"[]");}catch{return;}
 if(!Array.isArray(ids)||!ids.length)return;
 claimingPendingOrders=true;
 const remaining=[];
 for(const orderId of ids){
  const {error}=await supabase.rpc("claim_guest_order",{p_order_id:orderId});
  if(error){console.warn("Não foi possível vincular o pedido à conta:",error);remaining.push(orderId);}
 }
 try{if(remaining.length)localStorage.setItem("raky_pending_orders",JSON.stringify(remaining));else localStorage.removeItem("raky_pending_orders");}catch{}
 claimingPendingOrders=false;
 if(accountArea&&!accountArea.hidden)loadCustomerOrders();
}

let pendingOrdersArrow = null;

function displayOrdersArrowIfClosed() {
  if (!pendingOrdersArrow || !accountArea.hidden) {
    document.querySelector(".orders-arrow-hint")?.remove();
    return;
  }
  if (!document.body.contains(pendingOrdersArrow.hint)) {
    document.body.append(pendingOrdersArrow.hint);
  }
}

function showOrdersArrow(orderId) {
  const key = "raky_orders_arrow_seen_" + orderId;
  try { if (localStorage.getItem(key) === "1") return; } catch {}
  document.querySelector(".orders-arrow-hint")?.remove();
  const hint = document.createElement("button");
  hint.type = "button";
  hint.className = "orders-arrow-hint";
  hint.setAttribute("aria-label", "Toque aqui para abrir Suas encomendas");
  hint.innerHTML = "<span>☝🏻</span><small>Veja sua encomenda</small>";
  hint.addEventListener("click", () => {
    hint.remove();
    pendingOrdersArrow = null;
    try { localStorage.setItem(key, "1"); } catch {}
    if (accountArea.hidden) ordersShortcut.click();
  });
  pendingOrdersArrow = { hint };
  displayOrdersArrowIfClosed();
}

function showOrderFollowUp(orderCode) {
  if (!guestOrderBar) {
    guestOrderBar = document.createElement("aside");
    guestOrderBar.className = "guest-order-bar";
    guestOrderBar.setAttribute("aria-live", "polite");

    const copy = document.createElement("div");
    copy.className = "guest-order-copy";
    const heading = document.createElement("strong");
    const detail = document.createElement("p");
    const loginHint = document.createElement("p");
    loginHint.className = "guest-order-login-hint";
    loginHint.textContent = "Entre com Google uma única vez para acessar seus pedidos nas próximas compras.";
    copy.append(heading, detail, loginHint);

    const actions = document.createElement("div");
    actions.className = "guest-order-actions";
    const login = document.createElement("button");
    login.type = "button";
    login.className = "guest-order-login";
    login.textContent = "Entrar com Google";
    login.addEventListener("click", () => accountButton.click());

    actions.append(login);
    guestOrderBar.append(copy, actions);
    document.body.append(guestOrderBar);
    guestOrderBar._heading = heading;
    guestOrderBar._detail = detail;
    guestOrderBar._login = login;
    guestOrderBar._loginHint = loginHint;
  }

  guestOrderBar._heading.textContent = "🤍 Confirmação de pagamento enviada · " + orderCode;
  guestOrderBar._detail.textContent = "Recebemos seu aviso. O Pix ainda será conferido e o pet ainda não foi entregue.";
  guestOrderBar._login.hidden = Boolean(signedInUser);
  guestOrderBar._loginHint.hidden = Boolean(signedInUser);
  guestOrderBar.hidden = false;
}

const cartBar = document.createElement("button");
cartBar.type = "button";
cartBar.className = "cart-bar";
cartBar.hidden = true;
cartBar.addEventListener("click", openCart);
document.body.append(cartBar);

function displayVariation(value) {
  const normalized = (value || "Normal").trim();
  return normalized.toUpperCase() === "T" ? "" : normalized;
}
function money(value) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value) || 0);
}
function updateCartBar() {
  const quantity = cart.reduce((sum, pet) => sum + Number(pet.cartQuantity || 1), 0);
  const total = cart.reduce((sum, pet) => sum + Number(pet.price) * Number(pet.cartQuantity || 1), 0);
  cartBar.hidden = cart.length === 0;
  cartBar.textContent = "🛒 Carrinho · " + quantity + (quantity === 1 ? " pet" : " pets") + " · " + money(total);
}
function addToCart(pet) {
  if (guestOrderBar) guestOrderBar.hidden = true;
  const existing = cart.find(item => item.id === pet.id);
  if (existing) {
    if (Number(existing.cartQuantity || 1) >= Number(pet.quantity || 1)) {
      alert("Você já adicionou todas as unidades disponíveis desse pet.");
      return;
    }
    existing.cartQuantity = Number(existing.cartQuantity || 1) + 1;
  } else {
    cart.push({ ...pet, cartQuantity: 1 });
  }
  updateCartBar();
  render();
}
function toggleCartItem(pet) {
  if (guestOrderBar) guestOrderBar.hidden = true;
  const existing = cart.find(item => item.id === pet.id);
  if (!existing) { addToCart(pet); return; }
  existing.cartQuantity = Number(existing.cartQuantity || 1) - 1;
  if (existing.cartQuantity <= 0) cart = cart.filter(item => item.id !== pet.id);
  updateCartBar(); render();
}
function openCart() {
  if (signedInUser && !getSavedRobloxNick()) { openRobloxNickEditor(true); return; }
  document.querySelector("#purchase-modal")?.remove();
  const overlay = document.createElement("div");
  overlay.id = "purchase-modal";
  overlay.className = "purchase-overlay";
  const panel = document.createElement("section");
  panel.className = "purchase-panel cart-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  const close = document.createElement("button");
  close.type = "button"; close.className = "purchase-close"; close.textContent = "✕";
  close.onclick = () => overlay.remove();
  const title = document.createElement("h2"); title.textContent = "Seu carrinho";
  const list = document.createElement("div"); list.className = "cart-items";
  let total = 0;
  for (const pet of cart) {
    const quantity = Number(pet.cartQuantity || 1);
    total += Number(pet.price) * quantity;
    const row = document.createElement("div"); row.className = "cart-item";
    const label = document.createElement("span");
    label.textContent = pet.name + (displayVariation(pet.variation) ? " · " + displayVariation(pet.variation) : "");
    const quantityControls = document.createElement("div"); quantityControls.className = "cart-quantity-controls";
    const minus = document.createElement("button"); minus.type = "button"; minus.textContent = "−"; minus.setAttribute("aria-label", "Diminuir quantidade");
    minus.disabled = quantity <= 1;
    minus.onclick = () => { pet.cartQuantity = quantity - 1; updateCartBar(); overlay.remove(); openCart(); render(); };
    const quantityLabel = document.createElement("strong"); quantityLabel.textContent = "× " + quantity;
    const plus = document.createElement("button"); plus.type = "button"; plus.textContent = "+"; plus.setAttribute("aria-label", "Aumentar quantidade");
    plus.disabled = quantity >= Number(pet.quantity || 1);
    plus.onclick = () => { if (quantity < Number(pet.quantity || 1)) pet.cartQuantity = quantity + 1; updateCartBar(); overlay.remove(); openCart(); render(); };
    quantityControls.append(minus, quantityLabel, plus);
    const value = document.createElement("strong"); value.textContent = money(Number(pet.price) * quantity);
    const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "Remover";
    remove.onclick = () => { cart = cart.filter(item => item.id !== pet.id); updateCartBar(); overlay.remove(); if (cart.length) openCart(); else render(); };
    row.append(label, quantityControls, value, remove); list.append(row);
  }
  const totalLine = document.createElement("p"); totalLine.className = "cart-total"; totalLine.textContent = "Total: " + money(total);
  const form = document.createElement("form"); form.className = "purchase-form";
  const makeField = (labelText, name) => {
    const label = document.createElement("label"); label.textContent = labelText;
    const input = document.createElement("input"); input.name = name; input.required = true;
    label.append(input); form.append(label); return input;
  };
  const customer = makeField("Seu nome", "customer_name");
  const savedNick = getSavedRobloxNick();
  const nick = savedNick ? null : makeField("Nick do Roblox", "roblox_nick");
  const send = document.createElement("button"); send.type = "submit"; send.textContent = "Finalizar pedido";
  form.append(send);
  const notice = document.createElement("p"); notice.className = "purchase-notice";
  let activeCheckoutRequestId = null;
  form.addEventListener("submit", async event => {
    event.preventDefault();
    send.disabled = true;
    send.textContent = "Enviando...";
    let mailSent = false;
    try {
      const orderItems = cart.map(pet => ({
        pet_id: pet.id,
        quantity: Number(pet.cartQuantity || 1)
      }));
      const customerName = customer.value.trim();
      const customerNick = savedNick || nick.value.trim();
      activeCheckoutRequestId = getCheckoutRequestId({
        items: orderItems,
        customer_name: customerName,
        customer_email: signedInUser?.email || "",
        roblox_nick: customerNick
      });
      const { data, error } = await supabase.rpc("create_grouped_public_order", {
        p_request_id: activeCheckoutRequestId,
        p_items: orderItems,
        p_customer_name: customerName,
        p_customer_email: signedInUser?.email || "",
        p_roblox_nick: customerNick,
        p_customer_message: "Pedido feito pelo carrinho Luckercenter."
      });
      if (error) throw error;
      const created = Array.isArray(data) ? data[0] : data;
      if (!created?.id) throw new Error("O pedido foi criado, mas não recebemos seu número. Entre em contato com a vendedora antes de tentar novamente.");
      const orderCode = created.order_code || created.id;
      try { const cache=JSON.parse(localStorage.getItem("raky_pet_image_cache")||"{}"); for(const pet of cart)if(pet.id&&pet.image_url)cache[pet.id]=pet.image_url; localStorage.setItem("raky_pet_image_cache",JSON.stringify(cache)); } catch {}
      rememberPendingOrder(created.id);
      const orderDate = new Date().toLocaleString("pt-BR");
      const itemLines = cart.map(pet => {
        const quantity = Number(pet.cartQuantity || 1);
        return pet.name + (displayVariation(pet.variation) ? " " + displayVariation(pet.variation) : "") + " × " + quantity +
          " — " + money(Number(pet.price) * quantity);
      });
      const emailItems = itemLines.join("\n");
      try {
        if (!window.emailjs) throw new Error("EmailJS não está carregado.");
        await window.emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_ORDER_TEMPLATE_ID, {
          to_email: "luckerlululu@gmail.com",
          order_code: orderCode,
          order_id: created.id,
          customer_name: customerName,
          customer_email: signedInUser?.email || "",
          roblox_nick: customerNick,
          order_items: emailItems,
          pet_name: cart.map(pet => pet.name).join(", "),
          pet_variation: cart.map(pet => displayVariation(pet.variation)).filter(Boolean).join(", "),
          pet_price: money(total),
          order_total: money(total),
          order_date: orderDate,
          message: "Novo pedido recebido pela Luckercenter."
        });
        mailSent = true;
      } catch (mailError) {
        console.warn("Notificação por e-mail não enviada:", mailError);
      }

      notice.textContent = "Pedido criado! Faça o Pix e confirme o pagamento abaixo.";
      form.remove();
      const summary = document.createElement("p");
      summary.className = "payment-summary";
      summary.textContent = "Nome: " + customerName + " · Roblox: " + customerNick + " · Código: " + orderCode;
      const friendLink = document.createElement("a");
      friendLink.className = "roblox-friend-action";
      friendLink.href = "https://www.roblox.com/pt/users/4345186401/profile";
      friendLink.target = "_blank";
      friendLink.rel = "noopener";
      friendLink.textContent = "＋ Enviar pedido de amizade no Roblox";
      const pix = document.createElement("div");
      pix.className = "pix-box";
      pix.textContent = PIX_KEY ? "Chave Pix: " + PIX_KEY : "Chave Pix será informada pelo vendedor.";
      const copy = document.createElement("button");
      copy.type = "button";
      copy.className = "secondary-action";
      copy.textContent = "Copiar chave Pix";
      copy.onclick = async () => {
        try { await navigator.clipboard.writeText(PIX_KEY); copy.textContent = "Chave copiada!"; }
        catch { copy.textContent = "Chave Pix: " + PIX_KEY; }
      };
      const paid = document.createElement("button");
      paid.type = "button";
      paid.className = "payment-confirm-button";
      paid.textContent = "Já realizei o pagamento";
      paid.addEventListener("click", async () => {
        paid.disabled = true;
        paid.textContent = "Enviando confirmação...";
        try {
          const { error: confirmError } = await supabase.rpc("confirm_public_order_payment", { p_order_id: created.id, p_request_id: activeCheckoutRequestId });
          if (confirmError) throw confirmError;
          const celebration = document.createElement("section");
          celebration.className = "order-success";
          celebration.setAttribute("role", "status");
          const emoji = document.createElement("div"); emoji.className = "order-success-emoji"; emoji.textContent = "🎊";
          const heading = document.createElement("h2"); heading.textContent = "Confirmação enviada!";
          const message = document.createElement("p"); message.textContent = "Aviso de pagamento enviado! Vamos conferir o Pix. Acompanhe o status e a entrega em Suas encomendas.";
          const code = document.createElement("p"); code.className = "order-success-code"; code.textContent = "Número do pedido: " + orderCode;
          const thanks = document.createElement("p"); thanks.textContent = "Obrigada pela confiança! 💚";
          const track = document.createElement("button"); track.type = "button"; track.className = "track-order-button"; track.textContent = "Ver minhas encomendas"; track.addEventListener("click", () => { overlay.remove(); openCustomerOrders(); });
          celebration.append(emoji, heading, message, code, thanks, track);
          panel.replaceChildren(close, celebration);
          showOrderFollowUp(orderCode);
          showOrdersArrow(created.id);
          clearCheckoutRequestId(activeCheckoutRequestId);
          cart = []; updateCartBar(); render();
        } catch (confirmError) {
          notice.textContent = "Não foi possível enviar a confirmação: " + confirmError.message;
          paid.disabled = false;
          paid.textContent = "Tentar confirmar novamente";
        }
      });
      const pixHint = document.createElement("p");
      pixHint.className = "payment-hint";
      pixHint.textContent = "Se já realizou o Pix, toque em “Já realizei o pagamento”.";
      panel.append(summary, friendLink, pix, copy, pixHint, paid);
    } catch (error) {
      console.error("Falha ao criar pedido na Luckercenter:", error);
      const failureMessage = String(error?.message || "");
      const isValidationFailure = /estoque|carrinho|preencha|quantidade|disponível|inválid/i.test(failureMessage);
      notice.textContent = isValidationFailure
        ? failureMessage + " Confira o carrinho e tente novamente. 💚"
        : "A conexão não confirmou a resposta. Seu pedido pode ter sido registrado. Toque em “Tentar novamente”: vamos repetir a mesma tentativa sem criar outro pedido. Não faça um novo pedido enquanto isso. 💚";
      send.disabled = false;
      send.textContent = "Verificar / tentar novamente";
    }
  });
  panel.append(close, title, list, totalLine, form, notice);
  overlay.append(panel);
  overlay.addEventListener("click", event => { if (event.target === overlay) overlay.remove(); });
  document.body.append(overlay);
}

function render() {
  const term = search.value.trim().toLocaleLowerCase("pt-BR");
  let rows = pets.filter((pet) => {
    const text = `${pet.name} ${pet.variation || ""}`.toLocaleLowerCase("pt-BR");
    const petVariation = (pet.variation || "Normal").trim().toUpperCase();
    const variationGroups = {
      M: ["M", "MR", "MF"],
      MFR: ["MFR"],
      NFR: ["NFR"],
      N: ["N", "NF", "NR"],
      R: ["R"],
      F: ["F"],
      FR: ["FR"],
      normal: ["", "NORMAL"],
      outros: ["T"]
    };
    const matchesVariation = !variation.value ||
      (variationGroups[variation.value] || []).includes(petVariation);
    return text.includes(term) && matchesVariation && Number(pet.quantity) > 0;
  });

  if (sortMode === "price-asc") rows.sort((a, b) => Number(a.price) - Number(b.price));
  else if (sortMode === "price-desc") rows.sort((a, b) => Number(b.price) - Number(a.price));
  else rows.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  count.textContent = `${rows.length} pet(s) disponível(is)`;
  grid.replaceChildren();

  if (!rows.length) {
    const empty = document.createElement("div");
    empty.className = "state-card";
    empty.textContent = pets.length ? "Nenhum pet encontrado com esses filtros." : "Ainda não há pets publicados.";
    grid.append(empty);
    return;
  }

  for (const pet of rows) {
    const card = document.createElement("article");
    card.className = "pet-card";
    card.tabIndex=0;card.setAttribute("role","button");card.setAttribute("aria-label","Comprar "+pet.name);
    card.addEventListener("click",()=>toggleCartItem(pet));
    card.addEventListener("keydown",e=>{if(e.target!==card)return;if(e.key==="Enter"||e.key===" "){e.preventDefault();toggleCartItem(pet);}});
    const imageWrap = document.createElement("div");
    imageWrap.className = "pet-image-wrap";
    const img = document.createElement("img");
    img.className = "pet-image";
    img.src = pet.image_url || "";
    img.alt = pet.name;
    img.loading = "lazy";
    img.addEventListener("error", () => { img.hidden = true; });
    imageWrap.append(img);

    const info = document.createElement("div");
    info.className = "pet-info";
    const titleLine = document.createElement("div");
    titleLine.className = "pet-title-line";
    const name = document.createElement("h2");
    name.className = "pet-name";
    name.textContent = pet.name;
    const variationText = document.createElement("span");
    variationText.className = "pet-variation";
    variationText.textContent = displayVariation(pet.variation);
    if (variationText.textContent) titleLine.append(name, variationText);
    else titleLine.append(name);
    const bottom = document.createElement("div");
    bottom.className = "pet-bottom";
    const price = document.createElement("strong");
    price.className = "pet-price";
    price.textContent = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(pet.price));
    const stock = document.createElement("span");
    stock.className = "stock-label";
    stock.textContent = Number(pet.quantity) === 1 ? "1 disponível" : `${pet.quantity} disponíveis`;
    bottom.append(price, stock);
    info.append(titleLine, bottom);
    const addButton = document.createElement("button");
    addButton.type = "button";
    addButton.className = "add-cart-button";
    const selectedItem = cart.find(item => item.id === pet.id);
    const selectedQuantity = Number(selectedItem?.cartQuantity || 0);
    addButton.textContent = selectedQuantity ? "＋ Adicionar mais (" + selectedQuantity + ")" : "+ Adicionar";
    addButton.disabled = selectedQuantity >= Number(pet.quantity || 1);
    addButton.setAttribute("aria-pressed", String(selectedQuantity > 0));
    addButton.addEventListener("click", event => { event.stopPropagation(); addToCart(pet); });
    info.append(addButton);
    card.append(imageWrap, info);
    grid.append(card);
  }
}


function openPetPurchase(pet){
 if(signedInUser && !getSavedRobloxNick()){openRobloxNickEditor(true);return;}
 document.querySelector("#purchase-modal")?.remove();
 const overlay=document.createElement("div");overlay.id="purchase-modal";overlay.className="purchase-overlay";
 const panel=document.createElement("section");panel.className="purchase-panel";panel.setAttribute("role","dialog");panel.setAttribute("aria-modal","true");
 const close=document.createElement("button");close.type="button";close.className="purchase-close";close.textContent="✕";close.onclick=()=>overlay.remove();
 const title=document.createElement("h2");title.textContent="🐾 "+pet.name+(displayVariation(pet.variation)?" · "+displayVariation(pet.variation):"");
 const price=document.createElement("p");price.className="purchase-price";price.textContent=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(pet.price));
 const intro=document.createElement("p");intro.textContent="Preencha seus dados para solicitar este pet. O pedido só será confirmado após conferirmos o pagamento.";
 const pix=document.createElement("div");pix.className="pix-box";pix.textContent=PIX_KEY ? "Chave Pix: "+PIX_KEY : "Chave Pix será informada pelo vendedor.";
 const copy=document.createElement("button");copy.type="button";copy.className="secondary-action";copy.textContent="Copiar chave Pix";copy.onclick=async()=>{try{await navigator.clipboard.writeText(PIX_KEY);copy.textContent="Chave copiada!";}catch{copy.textContent="Copie: "+PIX_KEY;}};
 const friendLink=document.createElement("a");friendLink.className="roblox-friend-action";friendLink.href="https://www.roblox.com/pt/users/4345186401/profile";friendLink.target="_blank";friendLink.rel="noopener";friendLink.textContent="＋ Enviar pedido de amizade no Roblox";
 const wa=document.createElement("a");wa.className="whatsapp-action";wa.target="_blank";wa.rel="noopener";wa.href="https://wa.me/"+WHATSAPP+"?text="+encodeURIComponent("Olá! Tenho interesse em comprar o pet "+pet.name+(displayVariation(pet.variation)?" ("+displayVariation(pet.variation)+")":"")+" do catálogo da Luckercenter.");wa.textContent="Conversar pelo WhatsApp";
 const form=document.createElement("form");form.className="purchase-form";
 const field=(labelText,name,type)=>{const l=document.createElement("label");l.textContent=labelText;const i=document.createElement("input");i.name=name;i.type=type||"text";i.required=true;l.append(i);form.append(l);return i;};
 const customer=field("Seu nome","customer_name"),savedNick=getSavedRobloxNick(),nick=savedNick?null:field("Nick do Roblox","roblox_nick");
 const ml=document.createElement("label");ml.textContent="Mensagem (opcional)";const msg=document.createElement("textarea");msg.name="message";msg.rows=3;ml.append(msg);form.append(ml);
 const send=document.createElement("button");send.type="submit";send.textContent="Enviar pedido";form.append(send);
 const notice=document.createElement("p");notice.className="purchase-notice";
 form.addEventListener("submit",async e=>{e.preventDefault();send.disabled=true;notice.textContent="Enviando...";
 try{const {data,error}=await supabase.rpc("create_public_order",{p_pet_id:pet.id,p_customer_name:customer.value.trim(),p_customer_email:signedInUser?.email||"",p_roblox_nick:savedNick||nick.value.trim(),p_customer_message:msg.value.trim()});if(error)throw error;const order=Array.isArray(data)?data[0]:data;
 try{if(window.emailjs)await window.emailjs.send(EMAILJS_SERVICE_ID,EMAILJS_ORDER_TEMPLATE_ID,{pet_name:pet.name,pet_variation:displayVariation(pet.variation),pet_price:price.textContent,customer_name:customer.value.trim(),customer_email:signedInUser?.email||"",roblox_nick:savedNick||nick.value.trim(),message:msg.value.trim(),order_id:order.order_code||order.id});}catch(mailErr){console.warn("Notificação por e-mail falhou",mailErr);}
 notice.textContent="Pedido "+(order.order_code||"recebido")+" registrado! Aguarde nosso contato. O Pix será conferido manualmente antes da entrega.";form.reset();send.textContent="Pedido enviado";
 }catch(err){console.error("Falha ao criar pedido individual:",err);notice.textContent=/não está mais disponível|estoque/i.test(err.message||"")?"Esse pet acabou de esgotar. Atualize o catálogo para ver a disponibilidade. 💚":"Não foi possível concluir seu pedido agora. Tente novamente ou fale com a vendedora pelo chat. 💚";send.disabled=false;send.textContent="Tentar novamente";}});
 panel.append(close,title,price,intro,friendLink,pix,copy,wa,form,notice);overlay.append(panel);overlay.addEventListener("click",e=>{if(e.target===overlay)overlay.remove();});document.body.append(overlay);
}

let sellerAwayBanner=null,sellerGameBanner=null;
async function loadSellerPresence(){
 try{
  const {data,error}=await supabase.from("shop_settings").select("seller_absent,seller_return_at,seller_in_game").eq("id",1).maybeSingle();
  if(error)throw error;
  const returnAt=data?.seller_return_at||null;
  const absent=Boolean(data?.seller_absent)&&(!returnAt||Date.parse(returnAt)>Date.now());
  const inGame=Boolean(data?.seller_in_game)&&!absent;
  const anchor=document.querySelector(".catalog-controls");
  if(!sellerAwayBanner){
   sellerAwayBanner=document.createElement("aside");
   sellerAwayBanner.className="seller-away-banner";
   sellerAwayBanner.setAttribute("role","status");
   sellerAwayBanner.innerHTML='<span class="seller-away-moon" aria-hidden="true">🌙</span><span><strong></strong><span class="seller-away-message"></span></span>';
   if(anchor)anchor.parentNode.insertBefore(sellerAwayBanner,anchor);
  }
  const heading=sellerAwayBanner.querySelector("strong");
  const message=sellerAwayBanner.querySelector(".seller-away-message");
  if(absent){
   const returnTime=returnAt?new Date(returnAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"}):"em breve";
   heading.textContent="Atendimento temporariamente indisponível.";
   message.textContent="A loja voltará a funcionar "+(returnAt?"às ":"")+ " "+returnTime+". Você pode realizar seu pedido normalmente! Assim que retornarmos, seu pedido será atendido e entregue o mais breve possível. 🤍";
  }
  sellerAwayBanner.hidden=!absent;
  if(!sellerGameBanner){
   sellerGameBanner=document.createElement("aside");
   sellerGameBanner.className="seller-game-banner";
   sellerGameBanner.setAttribute("role","status");
   sellerGameBanner.innerHTML='<span class="seller-game-icon" aria-hidden="true">🎮</span><span><strong>Estou disponível dentro do jogo!</strong><span class="seller-game-message">Já comprou seu pet? Com o Join Aberto, é só entrar no meu jogo pelo Roblox para retirar. 💚</span></span>';
   if(anchor)anchor.parentNode.insertBefore(sellerGameBanner,anchor);
  }
  sellerGameBanner.hidden=!inGame;
 }catch(error){console.warn("Não foi possível consultar o aviso de disponibilidade:",error);}
}
async function loadCatalog() {
  if (!isSupabaseConfigured) {
    count.textContent = "Configuração pendente";
    grid.innerHTML = '<div class="state-card">O catálogo está pronto para conexão. Configure a URL e a chave pública do Supabase em assets/js/config.js.</div>';
    return;
  }

  count.textContent = "Carregando catálogo...";
  try {
    const response = await fetch("https://tbwqkfdfzldozdrjdylo.supabase.co/functions/v1/smart-worker", {
      method: "GET",
      cache: "no-store",
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`HTTP ${response.status}: ${detail || response.statusText}`);
    }
    const data = await response.json();
    pets = Array.isArray(data?.pets) ? data.pets : [];
    try { const cache=JSON.parse(localStorage.getItem("raky_pet_image_cache")||"{}"); for(const pet of pets)if(pet.id&&pet.image_url)cache[pet.id]=pet.image_url; localStorage.setItem("raky_pet_image_cache",JSON.stringify(cache)); } catch {}
    render();
  } catch (error) {
    count.textContent = "Não foi possível carregar";
    grid.replaceChildren();
    const errorCard = document.createElement("div");
    errorCard.className = "state-card";
    errorCard.textContent = "Falha técnica: " + (error.message || "Não foi possível acessar o catálogo");
    grid.append(errorCard);
    console.error("Falha ao carregar catálogo:", error);
  }
}

[search, variation].forEach((control) => {
  control.addEventListener("input", render);
  control.addEventListener("change", render);
});

const sortLabels = { "price-desc": "Maior preço ↓", "price-asc": "Menor preço ↑", name: "Ordem original ↕" };
sortToggle.addEventListener("click", () => {
  sortMode = sortMode === "price-desc" ? "price-asc" : sortMode === "price-asc" ? "name" : "price-desc";
  sortToggle.textContent = sortLabels[sortMode];
  sortToggle.setAttribute("aria-label", "Ordenação: " + sortLabels[sortMode] + ". Toque para alterar.");
  render();
});


const header=document.querySelector(".site-header");
const accountButton=document.createElement("button");
accountButton.type="button";accountButton.className="account-button";accountButton.innerHTML='<span aria-hidden="true">G</span> Entrar';accountButton.setAttribute("aria-label","Entrar com Google");
header.append(accountButton);
const ordersShortcut=document.createElement("button");
ordersShortcut.type="button";
ordersShortcut.className="orders-shortcut";
ordersShortcut.textContent="Suas encomendas";
function updateOrdersShortcut(activeCount=0){
  ordersShortcut.textContent=activeCount>0?`Suas encomendas · ${activeCount}`:"Suas encomendas";
  ordersShortcut.setAttribute("aria-label",activeCount>0?`Suas encomendas. ${activeCount} em andamento`:"Suas encomendas");
}
ordersShortcut.hidden=false;
ordersShortcut.setAttribute("aria-controls","customer-orders-area");
ordersShortcut.addEventListener("click",()=>{
  accountArea.hidden=!accountArea.hidden;
  displayOrdersArrowIfClosed();
  if(!accountArea.hidden){
    accountArea.scrollIntoView({behavior:"smooth",block:"start"});
    if(signedInUser)loadCustomerOrders();
    else customerOrders.replaceChildren(orderNode("p","account-empty","Entre com Google para acompanhar sua encomenda, ver os status e conversar com a vendedora."));
  }
});
header.append(ordersShortcut);
const accountArea=document.createElement("section");
accountArea.className="customer-account";accountArea.hidden=true;
accountArea.id="customer-orders-area";
accountArea.innerHTML='<div class="customer-account-top"><strong>Suas encomendas</strong><div class="customer-account-actions"><button type="button" class="edit-roblox-nick" hidden>Editar nick</button><button type="button" class="customer-history-button" aria-pressed="false">◷ Histórico</button><button type="button" class="account-refresh" hidden>↻</button><button type="button" class="customer-account-close" aria-label="Fechar minhas encomendas" title="Fechar">✕</button></div></div><button type="button" class="account-login-button">Entrar com Google</button><div class="customer-orders" aria-live="polite"></div>';
header.after(accountArea);
const accountHint=accountArea.querySelector(".customer-account-top strong");
const customerOrders=accountArea.querySelector(".customer-orders");
accountArea.querySelector(".customer-account-close").addEventListener("click",()=>{accountArea.hidden=true;displayOrdersArrowIfClosed();});
const refreshOrders=accountArea.querySelector(".account-refresh");
const customerHistoryButton=accountArea.querySelector(".customer-history-button");
const accountLoginButton=accountArea.querySelector(".account-login-button");
accountLoginButton.addEventListener("click",()=>accountButton.click());
const editRobloxNickButton=accountArea.querySelector(".edit-roblox-nick");
editRobloxNickButton.addEventListener("click",()=>openRobloxNickEditor(false));
let showingCustomerHistory=false;
let customerOrdersRequest=0;
let openCustomerChatOrderId=null;

const orderStatusInfo={
 received:["Pedido recebido","Se já fez o Pix, aguarde a conferência."],
 awaiting_payment:["Pix em conferência","Estamos verificando seu pagamento."],
 paid:["Pagamento confirmado","Vamos preparar a troca no Adopt Me."],
 preparing:["Troca em preparação","Sua encomenda está sendo preparada."],
 delivered:["Pet entregue","Troca concluída. Obrigada pela compra!"],
 cancelled:["Pedido cancelado","Esta encomenda foi cancelada."]
};
function orderStatusLabel(order){const info=order.status==="cancelled"?["Pagamento não realizado","Este pedido foi cancelado e os itens voltaram ao estoque."]:orderStatusInfo[order.status]||[order.status,""];const wrap=orderNode("div","customer-order-status-wrap");wrap.append(orderNode("span","customer-order-status",info[0]));if(info[1])wrap.append(orderNode("p","customer-order-explanation",info[1]));return wrap;}
function orderNode(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;}
function renderOrderConversation(order, messages){
 const wrap=orderNode("div","order-chat-wrap");
 const toggle=orderNode("button","order-chat-toggle","💬");toggle.type="button";toggle.setAttribute("aria-label","Abrir conversa do pedido");toggle.title="Conversar sobre este pedido";
 const lastMessage=(messages||[]).at(-1);
 const hint=orderNode("span","order-chat-hint",lastMessage?.sender_role==="seller"?"☝🏻 A vendedora te enviou uma mensagem. Toque no balão para ler.":lastMessage?.sender_role==="customer"?"Mensagem enviada. Aguardando resposta da vendedora.":"👈🏻 Precisa falar comigo? Toque no balão para conversar.");
 const panel=orderNode("section","order-conversation");panel.hidden=openCustomerChatOrderId!==order.id;
 const list=orderNode("div","order-message-list");
 for(const item of messages||[]){const bubble=orderNode("article","order-message "+(item.sender_role==="seller"?"from-seller":"from-customer"));bubble.append(orderNode("span","order-message-author",item.sender_role==="seller"?"Luckercenter":"Você"),orderNode("p","",item.message));if(item.delivery_start&&item.delivery_end)bubble.append(orderNode("small","order-message-window","🕒 "+new Date(item.delivery_start).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})+" – "+new Date(item.delivery_end).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})));bubble.append(orderNode("time","order-message-date",new Date(item.created_at).toLocaleString("pt-BR")));list.append(bubble);}
 if((messages||[]).length)panel.append(list);
 if(order.status!=="delivered"&&order.status!=="cancelled"){
  const form=document.createElement("form");form.className="order-message-form";
  const availability=orderNode("div","chat-availability");availability.append(orderNode("span","chat-mini-label","Escolha um horário para avisar quando você pode receber seu pet:"));
  const choices=[["Agora",0,1],["Manhã",9,12],["Tarde",12,18],["Noite",18,22],["Amanhã",9,12]];
  let selected=null;
  for(const [label,hour,endHour] of choices){const chip=orderNode("button","chat-chip chat-time-chip",label);chip.type="button";chip.addEventListener("click",async()=>{
   if(chip.disabled)return;
   let from=new Date(),to;
   if(label==="Amanhã")from.setDate(from.getDate()+1);
   else if(label!=="Agora"&&from.getHours()>=endHour)from.setDate(from.getDate()+1);
   if(label==="Agora"){to=new Date(from);to.setHours(to.getHours()+1);}
   else{from.setHours(hour,0,0,0);to=new Date(from);to.setHours(endHour,0,0,0);}
   const body=label==="Agora"?"Posso receber agora.":label==="Amanhã"?"Posso receber amanhã.":"Posso receber no período da "+(label==="Manhã"?"manhã":label==="Tarde"?"tarde":"noite")+".";
   chip.disabled=true;chip.textContent="Enviando...";
   const {error}=await supabase.from("order_messages").insert({order_id:order.id,sender_role:"customer",sender_id:signedInUser.id,message:body,delivery_start:from.toISOString(),delivery_end:to.toISOString()});
   if(error){alert("Não foi possível enviar: "+error.message);chip.disabled=false;chip.textContent=label;return;}
   await loadCustomerOrders();
  });availability.append(chip);}
  const input=document.createElement("textarea");input.rows=2;input.maxLength=2000;input.required=false;input.placeholder="Escreva uma mensagem...";
  const send=orderNode("button","","Enviar");send.type="submit";form.append(availability,input,send);
  form.addEventListener("submit",async e=>{
   e.preventDefault();const custom=input.value.trim();if(!custom)return;
   const body=custom;
   send.disabled=true;send.textContent="Enviando...";
   const {error}=await supabase.from("order_messages").insert({order_id:order.id,sender_role:"customer",sender_id:signedInUser.id,message:body});
   if(error){alert("Não foi possível enviar: "+error.message);send.disabled=false;send.textContent="Enviar";return;}
   await loadCustomerOrders();
  });
  panel.append(form);
 }
 toggle.setAttribute("aria-expanded",String(!panel.hidden));
 toggle.addEventListener("click",()=>{panel.hidden=!panel.hidden;openCustomerChatOrderId=panel.hidden?null:order.id;toggle.setAttribute("aria-expanded",String(!panel.hidden));hint.hidden=!panel.hidden;});wrap.append(toggle,hint,panel);return wrap;
}
async function loadCustomerOrders(){
 const requestedUserId=signedInUser?.id;
 const requestId=++customerOrdersRequest;
 if(!requestedUserId){customerOrders.replaceChildren();return;}
 accountHint.textContent="Suas encomendas";
 const {data,error}=await supabase.from("orders").select("*").or("user_id.eq."+requestedUserId+",customer_email.eq."+signedInUser.email).order("created_at",{ascending:false});
 if(signedInUser?.id!==requestedUserId||requestId!==customerOrdersRequest)return;
 if(error){customerOrders.replaceChildren(orderNode("p","account-empty","Não foi possível carregar: "+error.message));return;}
 const completedStatuses=["delivered","cancelled"];
 const activeOrderCount = new Set((data||[]).filter(order=>!completedStatuses.includes(order.status)).map(order=>order.id)).size;
 updateOrdersShortcut(activeOrderCount);
 const visibleOrders=(data||[]).filter(order=>showingCustomerHistory?completedStatuses.includes(order.status):!completedStatuses.includes(order.status));
 if(!visibleOrders.length){customerOrders.replaceChildren(orderNode("p","account-empty",showingCustomerHistory?"Seu histórico está vazio por enquanto.":(data?.length?"Você não tem pedidos em andamento. Os pedidos finalizados ficam em Histórico.":"Você ainda não tem pedidos vinculados a esta conta. Pedidos feitos antes do login podem não aparecer.")));return;}
 const orderIds=visibleOrders.map(order=>order.id);
 const {data:itemRows,error:itemError}=await supabase.from("order_items").select("*").in("order_id",orderIds);
 if(signedInUser?.id!==requestedUserId||requestId!==customerOrdersRequest)return;
 if(itemError){customerOrders.replaceChildren(orderNode("p","account-empty","Não foi possível carregar os itens dos pedidos: "+itemError.message));return;}
 const itemsByOrder={};
 for(const item of itemRows||[])(itemsByOrder[item.order_id] ||= []).push(item);
 const {data:messageRows,error:messageError}=await supabase.from("order_messages").select("*").in("order_id",orderIds).order("created_at",{ascending:true});
 if(signedInUser?.id!==requestedUserId||requestId!==customerOrdersRequest)return;
 if(messageError){customerOrders.replaceChildren(orderNode("p","account-empty","Não foi possível carregar as mensagens: "+messageError.message));return;}
 const messagesByOrder={};
 for(const item of messageRows||[])(messagesByOrder[item.order_id] ||= []).push(item);
 for(const order of visibleOrders){
  const lastMessage=(messagesByOrder[order.id]||[]).at(-1);
  if(lastMessage?.sender_role==="seller")showOrdersArrow("message_"+lastMessage.id);
 }
 const petIds=[...new Set((itemRows||[]).map(item=>item.pet_id).concat(visibleOrders.map(order=>order.pet_id)).filter(Boolean))];
 const petImagesById={};
 try { Object.assign(petImagesById,JSON.parse(localStorage.getItem("raky_pet_image_cache")||"{}")); } catch {}
 if(petIds.length){const {data:petRows}=await supabase.from("pets").select("id,image_url").in("id",petIds);for(const pet of petRows||[])if(pet.image_url)petImagesById[pet.id]=pet.image_url;}
 if(signedInUser?.id!==requestedUserId||requestId!==customerOrdersRequest)return;
 const renderedOrders=document.createDocumentFragment();
 for(const order of visibleOrders){
  const card=orderNode("article","customer-order-card"+(order.status==="delivered"?" order-completed":order.status==="cancelled"?" order-cancelled":""));
  const top=orderNode("div","customer-order-top");
  top.append(orderNode("strong","",order.order_code||"Pedido"),orderNode("span","",new Date(order.created_at).toLocaleDateString("pt-BR")));
  card.append(top);
  const items=itemsByOrder[order.id]?.length?itemsByOrder[order.id]:[{
   pet_id:order.pet_id,pet_name:order.pet_name,pet_variation:order.pet_variation,
   unit_price:order.pet_price,quantity:1
  }];
  for(const item of items){
   const summary=orderNode("div","customer-order-summary");
   const petImage=orderNode("img","customer-order-image");
   const imageUrl=item.image_url||item.pet_image_url||petImagesById[item.pet_id];
   if(imageUrl){petImage.src=imageUrl;petImage.alt=item.pet_name;petImage.loading="lazy";petImage.addEventListener("error",()=>{petImage.hidden=true;});}
   else{petImage.hidden=true;}
   const details=orderNode("div","customer-order-details");
   const quantity=Number(item.quantity||1);
   details.append(
    orderNode("h3","",item.pet_name+" · "+(item.pet_variation||"Normal")+" × "+quantity),
    orderNode("p","customer-order-price",money(Number(item.unit_price)*quantity))
   );
   summary.append(petImage,details);
   card.append(summary);
  }
  card.append(orderNode("p","customer-order-price","Total do pedido: "+money(order.pet_price)));
  card.append(orderStatusLabel(order));
  if(order.status!=="delivered"&&order.status!=="cancelled"){
   const sellerFinder=orderNode("section","customer-seller-finder");
   const sellerFinderCopy=orderNode("div","customer-seller-finder-copy");
   sellerFinderCopy.append(
    orderNode("span","customer-seller-finder-label","Para encontrar a vendedora no Adopt Me"),
    orderNode("strong","customer-seller-finder-nick","RaqueSantos380_2")
   );
   const copySellerNick=orderNode("button","customer-seller-finder-copy-button","Copiar nick");
   copySellerNick.type="button";
   copySellerNick.addEventListener("click",async()=>{
    try{
     await navigator.clipboard.writeText("RaqueSantos380_2");
     copySellerNick.textContent="Copiado! ✓";
     window.setTimeout(()=>{copySellerNick.textContent="Copiar nick";},1800);
    }catch{
     copySellerNick.textContent="Selecione o nick acima";
    }
   });
   sellerFinder.append(sellerFinderCopy,copySellerNick);
   card.append(sellerFinder);
  }
  if(order.status==="received"||order.status==="awaiting_payment"){
   const cancelButton=orderNode("button","customer-cancel-order","Cancelar pedido");
   cancelButton.type="button";
   cancelButton.addEventListener("click",async()=>{
    if(!confirm("Deseja realmente cancelar este pedido? Essa ação não poderá ser desfeita."))return;
    cancelButton.disabled=true;cancelButton.textContent="Cancelando...";
    const {error:cancelError}=await supabase.rpc("cancel_public_order",{p_order_id:order.id});
    if(cancelError){cancelButton.disabled=false;cancelButton.textContent="Cancelar pedido";alert("Não foi possível cancelar: "+cancelError.message);return;}
    await loadCustomerOrders();
   });
   card.append(cancelButton);
  }
  card.append(renderOrderConversation(order,messagesByOrder[order.id]||[]));
   renderedOrders.append(card);
 }
 if(signedInUser?.id===requestedUserId&&requestId===customerOrdersRequest)customerOrders.replaceChildren(renderedOrders);
}
function openCustomerOrders(){
 accountArea.hidden=false;
 displayOrdersArrowIfClosed();
 accountArea.scrollIntoView({behavior:"smooth",block:"start"});
 if(signedInUser)loadCustomerOrders();
 else customerOrders.replaceChildren(orderNode("p","account-empty","Entre com Google para acompanhar o status, a conferência do pagamento e a entrega do seu pedido."));
}
function getSavedRobloxNick(){return String(signedInUser?.user_metadata?.roblox_nick||"").trim();}
function openRobloxNickEditor(required=false){
 document.querySelector("#roblox-nick-modal")?.remove();
 const overlay=document.createElement("div");overlay.id="roblox-nick-modal";overlay.className="purchase-overlay";
 const panel=document.createElement("section");panel.className="purchase-panel";panel.setAttribute("role","dialog");panel.setAttribute("aria-modal","true");
 const title=document.createElement("h2");title.textContent=required?"Quase lá! 💚":"Seu nick do Roblox";
 const intro=document.createElement("p");intro.textContent=required?"Informe seu nick do Roblox para salvar na conta. Assim, ele será preenchido automaticamente nos próximos pedidos.":"Atualize seu nick do Roblox. O novo nick será usado nos próximos pedidos.";
 const form=document.createElement("form");form.className="purchase-form";const label=document.createElement("label");label.textContent="Nick do Roblox";const input=document.createElement("input");input.name="roblox_nick";input.required=true;input.maxLength=40;input.autocomplete="off";input.value=getSavedRobloxNick();label.append(input);form.append(label);
 const save=document.createElement("button");save.type="submit";save.textContent="Salvar nick";form.append(save);
 if(!required){const close=document.createElement("button");close.type="button";close.className="secondary-action";close.textContent="Cancelar";close.addEventListener("click",()=>overlay.remove());panel.append(close);}
 const notice=document.createElement("p");notice.className="purchase-notice";form.addEventListener("submit",async event=>{event.preventDefault();const value=input.value.trim();if(value.length<2){notice.textContent="Digite um nick válido.";return;}save.disabled=true;save.textContent="Salvando...";try{const {data,error}=await supabase.auth.updateUser({data:{roblox_nick:value}});if(error)throw error;signedInUser=data.user||signedInUser;editRobloxNickButton.hidden=false;overlay.remove();}catch(error){notice.textContent="Não foi possível salvar: "+error.message;save.disabled=false;save.textContent="Tentar novamente";}});
 panel.append(title,intro,form,notice);overlay.append(panel);document.body.append(overlay);input.focus();
}
accountButton.addEventListener("click",async()=>{
 if(signedInUser){await supabase.auth.signOut();return;}
 accountButton.disabled=true;accountButton.textContent="Abrindo Google...";
 const {error}=await supabase.auth.signInWithOAuth({provider:"google",options:{redirectTo:window.location.origin+window.location.pathname}});
 if(error){accountHint.textContent="Não foi possível iniciar o login: "+error.message;accountButton.disabled=false;accountButton.textContent="Entrar com Google";}
});
refreshOrders.addEventListener("click",loadCustomerOrders);
customerHistoryButton.addEventListener("click",()=>{showingCustomerHistory=!showingCustomerHistory;customerHistoryButton.textContent=showingCustomerHistory?"← Pedidos":"◷ Histórico";customerHistoryButton.classList.toggle("active",showingCustomerHistory);customerHistoryButton.setAttribute("aria-pressed",String(showingCustomerHistory));loadCustomerOrders();});
supabase?.auth.onAuthStateChange((_event,session)=>{
 signedInUser=session?.user||null;
 accountButton.disabled=false;
 if(signedInUser){accountButton.textContent="Sair";ordersShortcut.hidden=false;refreshOrders.hidden=false;editRobloxNickButton.hidden=false;accountLoginButton.hidden=true;window.setTimeout(()=>claimPendingOrders(signedInUser),0);if(!getSavedRobloxNick())openRobloxNickEditor(true);if(!accountArea.hidden)window.setTimeout(loadCustomerOrders,0);}
 else{accountButton.textContent="Entrar com Google";updateOrdersShortcut(0);ordersShortcut.hidden=false;refreshOrders.hidden=true;editRobloxNickButton.hidden=true;accountLoginButton.hidden=false;accountHint.textContent="Suas encomendas";loadCustomerOrders();}
});

loadCustomerOrders();
loadCatalog();
loadSellerPresence();
window.setInterval(loadSellerPresence,30000);
window.setInterval(()=>{if(signedInUser&&accountArea&&!accountArea.hidden)loadCustomerOrders();},15000);
