const toolbar=document.querySelector("#inventory-view .toolbar");
if(toolbar){
 const help=document.createElement("button");
 help.type="button";
 help.className="button-secondary bulk-tutorial-trigger";
 help.textContent="📖 Fazer tutorial";
 help.addEventListener("click",openTutorial);
 toolbar.append(help);
}
function openTutorial(){
 const overlay=document.createElement("div");
 overlay.className="bulk-tutorial-overlay";
 overlay.setAttribute("role","dialog");
 overlay.setAttribute("aria-modal","true");
 overlay.setAttribute("aria-label","Tutorial de valores em massa");
 const panel=document.createElement("section");
 panel.className="bulk-tutorial-card";
 const steps=[
  ["🐾","1. Abra a edição em massa","No Inventário, procure o botão “Edição em massa” e toque nele. A ferramenta vai abrir logo abaixo."],
  ["👉","2. Escolha a categoria","Toque em Pets para trabalhar com seus pets. Você também pode escolher brinquedos, roupas, veículos e outras categorias."],
  ["⬇️","3. Abra a seleção rápida","Ao lado das categorias, toque em “＋ Seleção rápida”. As opções vão aparecer. Toque novamente em “Fechar seleção rápida” quando quiser esconder."],
  ["💰","4. Escolha o preço","No primeiro campo, escolha o tipo: “Preço específico”, “Preço acima de” ou “Preço abaixo de”. Depois, digite o valor em reais. Exemplo: 0,00 para encontrar itens gratuitos."],
  ["🔢","5. Escolha quantos itens","Toque em “Selecionar 25”, “Selecionar 50”, “Selecionar 100” ou outro número. O sistema seleciona até essa quantidade de itens que correspondem ao filtro de preço. Sem preço preenchido, seleciona entre os itens visíveis."],
  ["✏️","6. Edite os selecionados","Toque em “Editar selecionados”. Você poderá preencher os nomes, as variações e os preços. Também pode aplicar o mesmo preço a todos."],
  ["✨","7. Use o nome do Elvebredd","Nos pets, digite o nome em inglês como aparece no Elvebredd e escolha a sugestão correta. O sistema consulta o valor e calcula o preço Luckercenter automaticamente. Se não encontrar o pet ou a variação, confira e informe o preço manualmente."],
  ["✅","8. Confira e salve","Confira cada nome, variação e preço antes de salvar. A variação em branco representa Normal. Depois de salvar, você pode continuar com o próximo lote."]
 ];
 let current=0;
 const top=document.createElement("div");top.className="bulk-tutorial-top";
 const heading=document.createElement("div");
 const eyebrow=document.createElement("p");eyebrow.className="eyebrow";eyebrow.textContent="GUIA PASSO A PASSO";
 const title=document.createElement("h2");title.textContent="Como colocar valores em massa";
 heading.append(eyebrow,title);
 const close=document.createElement("button");close.type="button";close.className="bulk-tutorial-close";close.textContent="✕";close.setAttribute("aria-label","Fechar tutorial");
 close.addEventListener("click",()=>overlay.remove());
 top.append(heading,close);
 const progress=document.createElement("div");progress.className="bulk-tutorial-progress";
 const icon=document.createElement("div");icon.className="bulk-tutorial-icon";
 const stepTitle=document.createElement("h3");
 const description=document.createElement("p");description.className="bulk-tutorial-description";
 const counter=document.createElement("p");counter.className="bulk-tutorial-counter";
 const actions=document.createElement("div");actions.className="bulk-tutorial-actions";
 const back=document.createElement("button");back.type="button";back.className="button-secondary";back.textContent="← Voltar";
 const next=document.createElement("button");next.type="button";next.textContent="Próximo →";
 back.addEventListener("click",()=>{if(current>0){current--;renderStep();}});
 next.addEventListener("click",()=>{if(current<steps.length-1){current++;renderStep();}else overlay.remove();});
 actions.append(back,next);
 function renderStep(){
  const s=steps[current];icon.textContent=s[0];stepTitle.textContent=s[1];description.textContent=s[2];
  counter.textContent="Passo "+(current+1)+" de "+steps.length;
  progress.replaceChildren();
  steps.forEach((_,i)=>{const dot=document.createElement("span");dot.className="bulk-tutorial-dot"+(i===current?" active":"")+(i<current?" done":"");progress.append(dot);});
  back.disabled=current===0;next.textContent=current===steps.length-1?"Entendi! ✓":"Próximo →";
 }
 panel.append(top,progress,icon,stepTitle,description,counter,actions);
 overlay.append(panel);
 overlay.addEventListener("click",e=>{if(e.target===overlay)overlay.remove();});
 document.addEventListener("keydown",function esc(e){if(e.key==="Escape"){overlay.remove();document.removeEventListener("keydown",esc);}});
 document.body.append(overlay);
 renderStep();
}
