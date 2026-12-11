import { supabase, isSupabaseConfigured } from "./supabaseClient.js";

const nav = document.querySelector(".admin-tabs");
const dashboard = document.querySelector("#dashboard-view");
const ordersView = document.querySelector("#orders-view");
const inventoryView = document.querySelector("#inventory-view");

if (nav && dashboard && ordersView && inventoryView && isSupabaseConfigured) {
  const tab = document.createElement("button");
  tab.type = "button";
  tab.className = "button-secondary pet-requests-tab";
  tab.textContent = "✧ Encomendas";
  tab.hidden = true;
  nav.append(tab);

  const view = document.createElement("section");
  view.id = "pet-requests-view";
  view.hidden = true;
  view.innerHTML =
    '<div class="orders-heading"><div><p class="eyebrow">PEDIDOS PERSONALIZADOS</p><h2>✧ Encomendas</h2></div><button type="button" class="button-secondary pet-requests-refresh">Atualizar</button></div><div class="notice pet-requests-status" role="status">As propostas aparecerão aqui.</div><section class="admin-orders-list pet-requests-list"></section>';
  dashboard.append(view);

  const status = view.querySelector(".pet-requests-status");
  const list = view.querySelector(".pet-requests-list");
  let active = false;
  let loadSequence = 0;

  const labels = {
    pending: "Aguardando sua avaliação",
    countered: "Contraproposta enviada · aguardando cliente",
    accepted: "Proposta aceita por você",
    declined: "Proposta recusada",
    counter_accepted: "Cliente aceitou a contraproposta",
    counter_rejected: "Cliente recusou a contraproposta",
    completed: "Encomenda concluída"
  };
  const node = (tag, cls, value) => {
    const item = document.createElement(tag);
    if (cls) item.className = cls;
    if (value !== undefined) item.textContent = value;
    return item;
  };
  const money = (value) =>
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value) || 0);

  function showRequests() {
    active = true;
    inventoryView.hidden = true;
    ordersView.hidden = true;
    view.hidden = false;
    load();
  }

  async function load() {
    if (!active) return;
    const sequence = ++loadSequence;
    status.textContent = "Carregando encomendas...";
    list.replaceChildren();

    const { data, error } = await supabase
      .from("pet_requests")
      .select("*")
      .order("created_at", { ascending: false });

    if (!active || sequence !== loadSequence) return;
    if (error) {
      status.textContent = "Não foi possível carregar: " + error.message;
      return;
    }
    if (!data?.length) {
      status.textContent = "Nenhuma proposta de encomenda recebida ainda.";
      return;
    }

    const chatIds = data
      .filter((request) => ["accepted", "counter_accepted", "completed"].includes(request.status))
      .map((request) => request.id);
    const grouped = {};

    if (chatIds.length) {
      const { data: messages, error: messageError } = await supabase
        .from("pet_request_messages")
        .select("*")
        .in("request_id", chatIds)
        .order("created_at", { ascending: true });

      if (!active || sequence !== loadSequence) return;
      if (messageError) {
        status.textContent = "Não foi possível carregar as conversas: " + messageError.message;
        return;
      }
      for (const message of messages || []) (grouped[message.request_id] ||= []).push(message);
    }

    status.textContent = data.length + (data.length === 1 ? " proposta recebida." : " propostas recebidas.");
    const cards = document.createDocumentFragment();

    for (const request of data) {
      if (!active || sequence !== loadSequence) return;
      const card = node("article", "admin-order-card pet-request-admin-card" + (request.status === "completed" ? " order-completed" : ""));
      const top = node("div", "order-top");
      top.append(
        node("strong", "", "Encomenda · " + request.id.slice(0, 8)),
        node("span", "order-date", new Date(request.created_at).toLocaleString("pt-BR"))
      );

      const remove = node("button", "pet-request-delete-button", "×");
      remove.type = "button";
      remove.title = "Excluir encomenda";
      remove.setAttribute("aria-label", "Excluir encomenda");
      remove.addEventListener("click", async () => {
        if (!confirm("Excluir esta encomenda e sua imagem? Esta ação não poderá ser desfeita.")) return;
        remove.disabled = true;
        const { error: imageError } = await supabase.storage
          .from("order-request-images")
          .remove([request.image_path]);
        if (imageError) {
          status.textContent = "Não foi possível remover a imagem: " + imageError.message;
          remove.disabled = false;
          return;
        }
        const { error: deleteError } = await supabase.from("pet_requests").delete().eq("id", request.id);
        if (deleteError) {
          status.textContent = "Imagem removida, mas não foi possível excluir a encomenda: " + deleteError.message;
          remove.disabled = false;
          return;
        }
        await load();
      });
      top.append(remove);
      card.append(top);

      card.append(node("p", "muted",
        "Cliente: " + request.customer_name +
        " · Roblox: " + request.roblox_nick +
        " · " + request.customer_email
      ));

      const { data: imageData, error: signedError } = await supabase.storage
        .from("order-request-images")
        .createSignedUrl(request.image_path, 3600);
      if (!active || sequence !== loadSequence) return;
      if (!signedError && imageData?.signedUrl) {
        const image = node("img", "pet-request-admin-image");
        image.src = imageData.signedUrl;
        image.alt = "Pet solicitado pelo cliente";
        image.loading = "lazy";
        card.append(image);
      } else {
        card.append(node("p", "muted", "Não foi possível carregar a imagem desta proposta."));
      }

      card.append(node("p", "pet-request-offer", "Oferta do cliente: " + money(request.offered_price)));
      if (request.counter_price !== null && request.counter_price !== undefined) {
        card.append(node("p", "pet-request-counter",
          "Sua contraproposta: " + money(request.counter_price) +
          (request.seller_message ? " · " + request.seller_message : "")
        ));
      }
      card.append(node("p", "pet-request-status", "Status: " + (labels[request.status] || request.status)));

      if (request.status === "pending") {
        const actions = node("div", "pet-request-admin-actions");
        const accept = node("button", "", "Aceitar proposta");
        const counter = node("button", "button-secondary", "Fazer contraproposta");
        const decline = node("button", "button-secondary", "Recusar");
        accept.type = counter.type = decline.type = "button";

        accept.addEventListener("click", () => updateRequest(
          request,
          { status: "accepted", responded_at: new Date().toISOString() },
          accept
        ));
        counter.addEventListener("click", () => counterDialog(request));
        decline.addEventListener("click", () => {
          if (confirm("Recusar esta proposta?")) {
            updateRequest(request, { status: "declined", responded_at: new Date().toISOString() }, decline);
          }
        });
        actions.append(accept, counter, decline);
        card.append(actions);
      }

      if (request.status === "countered") {
        card.append(node("p", "pet-request-counter", "Aguardando a resposta da cliente à sua contraproposta."));
      }

      if (request.status === "counter_accepted") {
        card.append(node("p", "pet-request-counter", "A cliente aceitou sua contraproposta. Combine os detalhes pelo chat."));
      }

      if (["accepted", "counter_accepted", "completed"].includes(request.status)) {
        card.append(buildConversation(request, grouped[request.id] || []));
        if (request.status !== "completed") {
          const complete = node("button", "pet-request-complete-button", "✓ Encomenda concluída");
          complete.type = "button";
          complete.addEventListener("click", async () => {
            if (!confirm("Confirmar que esta encomenda personalizada foi concluída?")) return;
            complete.disabled = true;
            const { error: completeError } = await supabase.from("pet_requests")
              .update({ status: "completed", completed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
              .eq("id", request.id);
            if (completeError) {
              status.textContent = "Não foi possível concluir: " + completeError.message;
              complete.disabled = false;
              return;
            }
            await load();
          });
          card.append(complete);
        }
      }

      cards.append(card);
    }

    if (active && sequence === loadSequence) list.replaceChildren(cards);
  }

  function buildConversation(request, messages) {
    const wrap = node("div", "order-chat-wrap pet-request-chat-wrap");
    const toggle = node("button", "order-chat-toggle", "💬");
    toggle.type = "button";
    toggle.title = "Conversar com a cliente";
    toggle.setAttribute("aria-label", "Abrir conversa da encomenda");
    toggle.setAttribute("aria-expanded", "false");

    const section = node("section", "order-conversation");
    section.hidden = true;
    const heading = node("div", "order-chat-heading");
    heading.append(node("strong", "", "Conversa com " + request.customer_name));
    const close = node("button", "order-chat-close", "Fechar");
    close.type = "button";
    close.addEventListener("click", () => {
      section.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
    });
    heading.append(close);
    section.append(heading);

    const messageList = node("div", "order-message-list");
    for (const message of messages) {
      const bubble = node("article", "order-message " + (message.sender_role === "seller" ? "from-seller" : "from-customer"));
      bubble.append(
        node("span", "order-message-author", message.sender_role === "seller" ? "Você" : "Cliente"),
        node("p", "", message.message),
        node("time", "order-message-date", new Date(message.created_at).toLocaleString("pt-BR"))
      );
      messageList.append(bubble);
    }
    if (!messages.length) messageList.append(node("p", "order-conversation-empty", "Ainda não há mensagens. Você pode iniciar a conversa."));
    section.append(messageList);

    if (request.status !== "completed") {
      const form = document.createElement("form");
      form.className = "order-message-form admin-message-form";
      const input = document.createElement("textarea");
      input.rows = 2;
      input.maxLength = 2000;
      input.placeholder = "Escreva uma mensagem para a cliente...";
      const send = node("button", "", "Enviar");
      send.type = "submit";
      form.append(input, send);

      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const body = input.value.trim();
        if (!body) return;
        send.disabled = true;
        const { data: authData } = await supabase.auth.getUser();
        if (!authData?.user) {
          status.textContent = "Sua sessão expirou. Entre novamente no painel.";
          send.disabled = false;
          return;
        }
        const { error } = await supabase.from("pet_request_messages").insert({
          request_id: request.id,
          sender_id: authData.user.id,
          sender_role: "seller",
          message: body
        });
        if (error) {
          status.textContent = "Não foi possível enviar: " + error.message;
          send.disabled = false;
          return;
        }
        await load();
      });
      section.append(form);
    } else {
      section.append(node("p", "order-conversation-empty", "Esta encomenda foi concluída. A conversa está encerrada."));
    }

    toggle.addEventListener("click", () => {
      section.hidden = !section.hidden;
      toggle.setAttribute("aria-expanded", String(!section.hidden));
    });
    wrap.append(toggle, section);
    return wrap;
  }

  async function updateRequest(request, values, button) {
    button.disabled = true;
    const { error } = await supabase.from("pet_requests")
      .update({ ...values, updated_at: new Date().toISOString() })
      .eq("id", request.id);
    if (error) {
      status.textContent = "Não foi possível atualizar: " + error.message;
      button.disabled = false;
      return;
    }
    await load();
  }

  function counterDialog(request) {
    const overlay = node("div", "editor-overlay");
    const panel = node("section", "editor-panel");
    panel.append(node("p", "eyebrow", "CONTRAPROPOSTA"), node("h2", "", "Enviar outro valor"));

    const form = document.createElement("form");
    form.className = "pet-editor-form";
    const priceLabel = node("label", "", "Sua contraproposta (R$)");
    const price = document.createElement("input");
    price.type = "number";
    price.min = "0.01";
    price.step = "0.01";
    price.required = true;
    price.value = String(request.offered_price);
    priceLabel.append(price);
    form.append(priceLabel);

    const messageLabel = node("label", "", "Mensagem (opcional)");
    const message = document.createElement("textarea");
    message.rows = 3;
    message.maxLength = 500;
    message.placeholder = "Explique sua proposta...";
    messageLabel.append(message);
    form.append(messageLabel);

    const actions = node("div", "editor-actions");
    const cancel = node("button", "button-secondary", "Cancelar");
    const send = node("button", "", "Enviar contraproposta");
    cancel.type = "button";
    send.type = "submit";
    actions.append(cancel, send);
    form.append(actions);

    const notice = node("p", "muted", "A cliente poderá aceitar ou recusar pelo site.");
    cancel.addEventListener("click", () => overlay.remove());
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const amount = Number(String(price.value).replace(",", "."));
      if (!Number.isFinite(amount) || amount <= 0) {
        notice.textContent = "Informe um valor válido.";
        return;
      }
      send.disabled = true;
      const { error } = await supabase.from("pet_requests").update({
        status: "countered",
        counter_price: amount,
        seller_message: message.value.trim() || null,
        updated_at: new Date().toISOString(),
        responded_at: new Date().toISOString()
      }).eq("id", request.id);

      if (error) {
        notice.textContent = "Não foi possível enviar: " + error.message;
        send.disabled = false;
        return;
      }
      overlay.remove();
      await load();
    });

    panel.append(form, notice);
    overlay.append(panel);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) overlay.remove();
    });
    document.body.append(overlay);
  }

  tab.addEventListener("click", showRequests);
  document.querySelector("#show-inventory-button")?.addEventListener("click", () => {
    active = false;
    loadSequence++;
    view.hidden = true;
  });
  document.querySelector("#show-orders-button")?.addEventListener("click", () => {
    active = false;
    loadSequence++;
    view.hidden = true;
  });
  document.querySelector("#admin-history-button")?.addEventListener("click", () => {
    active = false;
    loadSequence++;
    view.hidden = true;
  });
  view.querySelector(".pet-requests-refresh").addEventListener("click", load);

  async function updateTabVisibility(session) {
    if (!session?.user) {
      tab.hidden = true;
      active = false;
      view.hidden = true;
      loadSequence++;
      return;
    }
    const { data, error } = await supabase.rpc("is_raky_admin");
    tab.hidden = Boolean(error || !data);
    if (tab.hidden) {
      active = false;
      view.hidden = true;
      loadSequence++;
    }
  }

  supabase.auth.onAuthStateChange((_event, session) => {
    window.setTimeout(() => updateTabVisibility(session), 0);
  });
  supabase.auth.getSession().then(({ data }) => updateTabVisibility(data.session));
}
