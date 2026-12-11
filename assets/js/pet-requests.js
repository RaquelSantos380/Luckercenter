import { supabase, isSupabaseConfigured } from "./supabaseClient.js";

const header = document.querySelector(".site-header");
const accountArea = document.querySelector("#customer-orders-area");

if (!header || !accountArea || !isSupabaseConfigured) {
  console.warn("Área de encomendas personalizadas indisponível.");
} else {
  const requestButton = document.createElement("button");
  requestButton.type = "button";
  requestButton.className = "request-pet-button";
  requestButton.textContent = "✧ Encomendar pet";
  requestButton.setAttribute("aria-label", "Fazer uma encomenda personalizada");
  header.append(requestButton);

  const requestArea = document.createElement("section");
  requestArea.className = "pet-request-area";
  requestArea.innerHTML =
    '<div class="pet-request-heading"><div><span class="pet-request-kicker">PEDIDOS ESPECIAIS</span><strong>Encomendas personalizadas</strong><p>Propostas de pets que você pediu fora do catálogo.</p></div></div><div class="pet-request-list" aria-live="polite"></div>';
  accountArea.append(requestArea);

  const list = requestArea.querySelector(".pet-request-list");
  let currentUser = null;
  let requestLoadId = 0;

  const money = (value) =>
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value) || 0);
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function openRequestArea() {
    accountArea.hidden = false;
    accountArea.scrollIntoView({ behavior: "smooth", block: "start" });
    loadRequests();
  }

  function showLoginRequired() {
    alert("Entre com Google para enviar e acompanhar sua encomenda personalizada.");
    const login = document.querySelector(".account-button") || document.querySelector(".account-login-button");
    login?.click();
  }

  function openForm() {
    if (!currentUser) {
      showLoginRequired();
      return;
    }

    document.querySelector("#pet-request-modal")?.remove();

    const overlay = el("div", "purchase-overlay");
    overlay.id = "pet-request-modal";
    const panel = el("section", "purchase-panel pet-request-form-panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");

    const close = el("button", "purchase-close", "✕");
    close.type = "button";
    close.setAttribute("aria-label", "Fechar formulário");
    close.addEventListener("click", () => overlay.remove());

    const title = el("h2", "", "Encomendar um pet");
    const intro = el("p", "pet-request-intro", "Envie uma foto do pet que procura e sua oferta. A vendedora vai avaliar e responder por aqui.");

    const form = document.createElement("form");
    form.className = "purchase-form";

    const field = (labelText, name, type = "text") => {
      const label = el("label", "", labelText);
      const input = document.createElement("input");
      input.name = name;
      input.type = type;
      input.required = true;
      label.append(input);
      form.append(label);
      return input;
    };

    const name = field("Seu nome", "customer_name");
    name.maxLength = 100;
    name.value = String(currentUser.user_metadata?.full_name || currentUser.user_metadata?.name || "").slice(0, 100);

    const nick = field("Nick do Roblox", "roblox_nick");
    nick.maxLength = 40;
    nick.autocomplete = "off";
    nick.value = String(currentUser.user_metadata?.roblox_nick || "");

    const photoLabel = el("label", "", "Foto do pet desejado (JPG, PNG ou WEBP)");
    const file = document.createElement("input");
    file.type = "file";
    file.accept = "image/jpeg,image/png,image/webp";
    file.required = true;
    photoLabel.append(file);
    form.append(photoLabel);

    const preview = el("img", "pet-request-preview");
    preview.alt = "Prévia da foto do pet";
    preview.hidden = true;
    form.append(preview);

    const cropButton = el("button", "secondary-action", "Ajustar e cortar foto");
    cropButton.type = "button";
    cropButton.disabled = true;
    form.append(cropButton);

    const photoHint = el("p", "pet-request-photo-hint", "Escolha uma foto do pet. Recortar é opcional — você pode enviar a imagem original.");
    form.append(photoHint);

    let cropper = null;
    let croppedBlob = null;
    let sourceUrl = null;
    let croppedUrl = null;

    const destroyCropper = () => {
      if (cropper) {
        cropper.destroy();
        cropper = null;
      }
    };

    file.addEventListener("change", () => {
      croppedBlob = null;
      cropButton.disabled = true;
      const chosen = file.files?.[0];
      if (!chosen) return;

      if (!["image/jpeg", "image/png", "image/webp"].includes(chosen.type) || chosen.size > 5 * 1024 * 1024) {
        photoHint.textContent = "Use JPG, PNG ou WEBP de até 5 MB.";
        file.value = "";
        preview.hidden = true;
        return;
      }

      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      if (croppedUrl) URL.revokeObjectURL(croppedUrl);
      sourceUrl = URL.createObjectURL(chosen);
      preview.src = sourceUrl;
      preview.hidden = false;
      cropButton.disabled = false;
      photoHint.textContent = "Foto selecionada! Você pode enviar assim mesmo ou cortar se quiser.";
    });

    cropButton.addEventListener("click", () => {
      if (!preview.src || !window.Cropper) {
        photoHint.textContent = "Não foi possível abrir o editor de imagem. Atualize a página e tente novamente.";
        return;
      }

      document.querySelector("#request-crop-modal")?.remove();
      const cropOverlay = el("div", "editor-overlay");
      cropOverlay.id = "request-crop-modal";
      const cropPanel = el("section", "editor-panel crop-panel");
      cropPanel.append(el("h2", "", "Ajustar foto do pet"));

      const cropImage = el("img", "crop-image");
      cropImage.src = croppedUrl || sourceUrl;
      cropPanel.append(cropImage);

      const actions = el("div", "editor-actions");
      const cancel = el("button", "button-secondary", "Cancelar");
      const usePhoto = el("button", "", "Usar foto");
      cancel.type = usePhoto.type = "button";
      actions.append(cancel, usePhoto);
      cropPanel.append(actions);
      cropOverlay.append(cropPanel);
      document.body.append(cropOverlay);

      const cleanup = () => {
        destroyCropper();
        cropOverlay.remove();
      };

      cancel.addEventListener("click", cleanup);
      cropper = new window.Cropper(cropImage, {
        viewMode: 1,
        dragMode: "move",
        aspectRatio: 1,
        autoCropArea: 0.9,
        responsive: true,
        background: false
      });

      usePhoto.addEventListener("click", () => {
        usePhoto.disabled = true;
        cropper.getCroppedCanvas({
          width: 700,
          height: 700,
          imageSmoothingQuality: "high"
        }).toBlob((blob) => {
          if (!blob) {
            photoHint.textContent = "Não foi possível recortar a foto. Tente novamente.";
            usePhoto.disabled = false;
            return;
          }
          croppedBlob = blob;
          if (croppedUrl) URL.revokeObjectURL(croppedUrl);
          croppedUrl = URL.createObjectURL(blob);
          preview.src = croppedUrl;
          photoHint.textContent = "Foto ajustada e pronta para enviar.";
          cleanup();
        }, "image/jpeg", 0.88);
      });
    });

    const price = field("Quanto você gostaria de pagar? (R$)", "offered_price", "number");
    price.min = "0.01";
    price.step = "0.01";
    price.placeholder = "Ex.: 35,00";
    price.inputMode = "decimal";

    const deadline = el("p", "pet-request-deadline", "⏳ O prazo depende da dificuldade de encontrar o pet. A vendedora vai confirmar os detalhes após avaliar sua proposta.");
    const send = el("button", "", "Enviar proposta");
    send.type = "submit";
    form.append(deadline, send);

    const notice = el("p", "purchase-notice");
    notice.setAttribute("role", "status");
    form.append(notice);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const chosen = file.files?.[0];
      if (!chosen) {
        notice.textContent = "Selecione uma foto do pet antes de enviar.";
        return;
      }

      const amount = Number(String(price.value).replace(",", "."));
      if (!Number.isFinite(amount) || amount <= 0) {
        notice.textContent = "Informe uma oferta válida.";
        return;
      }
      if (name.value.trim().length < 2 || nick.value.trim().length < 2) {
        notice.textContent = "Preencha seu nome e nick do Roblox.";
        return;
      }
      if (!currentUser?.email) {
        notice.textContent = "Sua conta precisa ter um e-mail confirmado para enviar a proposta.";
        return;
      }

      send.disabled = true;
      send.textContent = "Enviando...";
      const imageBlob = croppedBlob || chosen;
      const imageType = croppedBlob ? "image/jpeg" : chosen.type;
      const imageExt = croppedBlob ? "jpg" : ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[chosen.type] || "jpg");
      const path = currentUser.id + "/" + crypto.randomUUID() + "." + imageExt;

      try {
        const { error: uploadError } = await supabase.storage
          .from("order-request-images")
          .upload(path, imageBlob, { contentType: imageType, upsert: false });
        if (uploadError) throw uploadError;

        const { data, error } = await supabase.from("pet_requests").insert({
          user_id: currentUser.id,
          customer_name: name.value.trim(),
          customer_email: currentUser.email,
          roblox_nick: nick.value.trim(),
          image_path: path,
          offered_price: amount
        }).select("id,created_at").single();

        if (error) {
          await supabase.storage.from("order-request-images").remove([path]);
          throw error;
        }

        form.reset();
        preview.hidden = true;
        croppedBlob = null;
        cropButton.disabled = true;
        const success = el("section", "pet-request-success");
        success.setAttribute("role", "status");
        success.setAttribute("aria-live", "assertive");
        success.append(el("div", "pet-request-success-icon", "✓"));
        success.append(el("p", "pet-request-success-kicker", "ENVIO CONFIRMADO"));
        success.append(el("h2", "", "Sua proposta foi enviada com sucesso!"));
        success.append(el("p", "", "Recebemos sua encomenda. Ela já está registrada e aguardando avaliação do vendedor."));
        success.append(el("p", "pet-request-success-note", "Você poderá acompanhar o andamento e ver a resposta em “Suas encomendas”."));
        const goOrders = el("button", "pet-request-success-button", "Ver minhas encomendas");
        goOrders.type = "button";
        goOrders.addEventListener("click", () => {
          overlay.remove();
          accountArea.hidden = false;
          requestArea.hidden = false;
          accountArea.scrollIntoView({ behavior: "smooth", block: "start" });
          loadRequests();
        });
        success.append(goOrders);
        panel.replaceChildren(close, success);
        await loadRequests();
      } catch (error) {
        console.error("Falha ao enviar encomenda personalizada:", error);
        notice.textContent = "Não foi possível enviar: " + (error.message || "tente novamente.");
        send.disabled = false;
        send.textContent = "Tentar novamente";
      }
    });

    panel.append(close, title, intro, form);
    overlay.append(panel);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) overlay.remove();
    });
    document.body.append(overlay);
  }

  async function loadRequests() {
    const userId = currentUser?.id;
    const loadId = ++requestLoadId;
    if (!userId) {
      list.replaceChildren(el("p", "account-empty", "Entre com Google para acompanhar suas propostas."));
      return;
    }

    list.replaceChildren(el("p", "account-empty", "Carregando suas encomendas..."));
    const { data, error } = await supabase
      .from("pet_requests")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (currentUser?.id !== userId || loadId !== requestLoadId) return;
    if (error) {
      list.replaceChildren(el("p", "account-empty", "Não foi possível carregar: " + error.message));
      return;
    }
    if (!data?.length) {
      list.replaceChildren(el("p", "account-empty", "Você ainda não enviou propostas de encomenda."));
      return;
    }

    const chatIds = data.filter((item) => ["accepted", "counter_accepted", "completed"].includes(item.status)).map((item) => item.id);
    const grouped = {};
    if (chatIds.length) {
      const { data: messages, error: messageError } = await supabase
        .from("pet_request_messages")
        .select("*")
        .in("request_id", chatIds)
        .order("created_at", { ascending: true });
      if (messageError) {
        list.replaceChildren(el("p", "account-empty", "Não foi possível carregar as conversas: " + messageError.message));
        return;
      }
      for (const message of messages || []) (grouped[message.request_id] ||= []).push(message);
    }

    const cards = document.createDocumentFragment();
    for (const request of data) {
      if (currentUser?.id !== userId || loadId !== requestLoadId) return;
      const card = el("article", "pet-request-card");
      const top = el("div", "pet-request-card-top");
      top.append(
        el("strong", "", "Sua oferta: " + money(request.offered_price)),
        el("time", "", new Date(request.created_at).toLocaleString("pt-BR"))
      );
      card.append(top);

      const { data: imageData, error: imageError } = await supabase.storage
        .from("order-request-images")
        .createSignedUrl(request.image_path, 3600);
      if (!imageError && imageData?.signedUrl) {
        const img = el("img", "pet-request-card-image");
        img.src = imageData.signedUrl;
        img.alt = "Pet solicitado";
        img.loading = "lazy";
        card.append(img);
      }

      const labels = {
        pending: "Aguardando avaliação da vendedora",
        countered: "Você recebeu uma contraproposta",
        accepted: "Proposta aceita pela vendedora",
        declined: "Proposta recusada",
        counter_accepted: "Você aceitou a contraproposta",
        counter_rejected: "Contraproposta recusada",
        completed: "Encomenda concluída 🎉"
      };
      card.append(el("p", "pet-request-status", labels[request.status] || request.status));

      if (request.status === "countered") {
        card.append(el("p", "pet-request-counter",
          "A vendedora propôs " + money(request.counter_price) +
          (request.seller_message ? " · " + request.seller_message : "")
        ));
        const actions = el("div", "pet-request-actions");
        const accept = el("button", "", "Aceitar contraproposta");
        const reject = el("button", "secondary-action", "Recusar");
        accept.type = reject.type = "button";
        accept.addEventListener("click", () => respond(request.id, "accept", accept, reject));
        reject.addEventListener("click", () => respond(request.id, "reject", reject, accept));
        actions.append(accept, reject);
        card.append(actions);
      }

      if (["accepted", "counter_accepted", "completed"].includes(request.status)) {
        card.append(buildConversation(request, grouped[request.id] || []));
      }

      cards.append(card);
    }
    if (currentUser?.id === userId && loadId === requestLoadId) list.replaceChildren(cards);
  }

  function buildConversation(request, messages) {
    const wrap = el("div", "order-chat-wrap pet-request-chat-wrap");
    const toggle = el("button", "order-chat-toggle", "💬");
    toggle.type = "button";
    toggle.title = "Conversar com a vendedora";
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Abrir conversa da encomenda");

    const section = el("section", "order-conversation");
    section.hidden = true;
    const heading = el("div", "order-chat-heading");
    heading.append(el("strong", "", "Conversa com a vendedora"));
    const close = el("button", "order-chat-close", "Fechar");
    close.type = "button";
    close.addEventListener("click", () => {
      section.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
    });
    heading.append(close);
    section.append(heading);

    const messageList = el("div", "order-message-list");
    for (const message of messages) {
      const bubble = el("article", "order-message " + (message.sender_role === "seller" ? "from-seller" : "from-customer"));
      bubble.append(
        el("span", "order-message-author", message.sender_role === "seller" ? "Vendedora" : "Você"),
        el("p", "", message.message),
        el("time", "order-message-date", new Date(message.created_at).toLocaleString("pt-BR"))
      );
      messageList.append(bubble);
    }
    if (!messages.length) messageList.append(el("p", "order-conversation-empty", "Ainda não há mensagens."));

    section.append(messageList);
    if (request.status !== "completed") {
      const form = document.createElement("form");
      form.className = "order-message-form";
      const input = document.createElement("textarea");
      input.rows = 2;
      input.maxLength = 2000;
      input.placeholder = "Escreva uma mensagem...";
      const send = el("button", "", "Enviar");
      send.type = "submit";
      form.append(input, send);
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const body = input.value.trim();
        if (!body) return;
        send.disabled = true;
        const { error } = await supabase.from("pet_request_messages").insert({
          request_id: request.id,
          sender_id: currentUser.id,
          sender_role: "customer",
          message: body
        });
        if (error) {
          alert("Não foi possível enviar: " + error.message);
          send.disabled = false;
          return;
        }
        await loadRequests();
      });
      section.append(form);
    } else {
      section.append(el("p", "order-conversation-empty", "Esta encomenda foi concluída. A conversa está encerrada."));
    }

    toggle.addEventListener("click", () => {
      section.hidden = !section.hidden;
      toggle.setAttribute("aria-expanded", String(!section.hidden));
    });
    wrap.append(toggle, section);
    return wrap;
  }

  async function respond(requestId, response, button, otherButton) {
    button.disabled = true;
    if (otherButton) otherButton.disabled = true;
    const { error } = await supabase.rpc("respond_to_pet_request", {
      p_request_id: requestId,
      p_response: response
    });
    if (error) {
      alert("Não foi possível registrar sua resposta: " + error.message);
      button.disabled = false;
      if (otherButton) otherButton.disabled = false;
      return;
    }
    await loadRequests();
  }

  requestButton.addEventListener("click", () => {
    if (!currentUser) {
      showLoginRequired();
      return;
    }
    openRequestArea();
    openForm();
  });

  document.querySelector(".orders-shortcut")?.addEventListener("click", () => {
    window.setTimeout(() => {
      if (!accountArea.hidden) loadRequests();
    }, 0);
  });

  supabase.auth.onAuthStateChange((_event, session) => {
    currentUser = session?.user || null;
    if (!currentUser && !accountArea.hidden) {
      list.replaceChildren(el("p", "account-empty", "Entre com Google para acompanhar suas propostas."));
    }
    if (currentUser && !accountArea.hidden) window.setTimeout(loadRequests, 0);
  });

  supabase.auth.getSession().then(({ data }) => {
    currentUser = data.session?.user || null;
    if (currentUser && !accountArea.hidden) loadRequests();
  });

  window.setInterval(() => {
    if (currentUser && !accountArea.hidden) loadRequests();
  }, 30000);
}
