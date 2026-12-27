const toolbar=document.querySelector("#inventory-view .toolbar");
if(toolbar){
 const help=document.createElement("button");
 help.type="button";help.className="button-secondary bulk-tutorial-trigger";
 help.textContent="📖 Fazer tutorial";help.addEventListener("click",openGuidedTutorial);toolbar.append(help);
}
function openGuidedTutorial(){
 const inventory=document.querySelector("#inventory-view");
 const bulkToggle=[...inventory.querySelectorAll("button")].find(b=>b.textContent.trim()==="✎ Edição em massa");
 const bulkPanel=document.querySelector(".bulk-manager");
 if(!bulkToggle||!bulkPanel){alert("Abra o Inventário e tente novamente.");return;}
 let step=0,target=null,advanceHandler=null;
 const overlay=document.createElement("div");overlay.className="bulk-tutorial-guide";
 overlay.setAttribute("role","dialog");overlay.setAttribute("aria-modal","true");overlay.setAttribute("aria-label","Tutorial guiado de edição em massa");
 const card=document.createElement("section");card.className="bulk-tutorial-coach";
 const arrow=document.createElement("div");arrow.className="bulk-tutorial-arrow";
 const heading=document.createElement("h3");
 const message=document.createElement("p");
 const counter=document.createElement("small");
 const actions=document.createElement("div");actions.className="bulk-tutorial-guide-actions";
 const close=document.createElement("button");close.type="button";close.className="button-secondary";close.textContent="Sair do tutorial";
 const next=document.createElement("button");next.type="button";next.textContent="Próximo →";
 actions.append(close,next);card.append(arrow,heading,message,counter,actions);overlay.append(card);
 const steps=[
  {title:"1. Abra a edição em massa",text:"Toque no botão destacado. A ferramenta vai abrir logo abaixo da barra do inventário.",find:()=>bulkToggle,click:true,after:()=>{if(bulkPanel.hidden)bulkToggle.click();}},
  {title:"2. Escolha a categoria",text:"Toque em “Pets” para trabalhar com os pets. As outras categorias servem para brinquedos, roupas, veículos, figurinhas e demais itens.",find:()=>[...bulkPanel.querySelectorAll(".bulk-category")].find(b=>b.textContent.includes("Pets")),click:true},
  {title:"3. Abra a seleção rápida",text:"Toque aqui para abrir as opções de seleção rápida. Toque novamente no mesmo botão quando quiser fechar essa área.",find:()=>bulkPanel.querySelector(".bulk-quick-toggle"),click:true},
  {title:"4. Selecionar todos os visíveis",text:"Esta opção marca todos os itens que estão aparecendo na categoria e na pesquisa atual. Toque em Próximo para continuar sem alterar sua seleção.",find:()=>bulkPanel.querySelector(".bulk-quick-panel button:nth-of-type(1)")},
  {title:"5. Selecionar 25",text:"Seleciona até 25 itens de uma vez. Se houver um filtro de preço preenchido, escolhe apenas itens que combinam com esse filtro.",find:()=>[...bulkPanel.querySelectorAll(".bulk-quick-panel button")].find(b=>b.textContent.trim()==="Selecionar 25")},
  {title:"6. Selecionar 50",text:"Faz a mesma coisa, mas seleciona até 50 itens. Os botões 100, 150 e 200 funcionam da mesma forma, mudando apenas a quantidade.",find:()=>[...bulkPanel.querySelectorAll(".bulk-quick-panel button")].find(b=>b.textContent.trim()==="Selecionar 50")},
  {title:"7. Reiniciar lotes",text:"Use esta opção para limpar a seleção e recomeçar os lotes. Atenção: ela limpa os itens que estão selecionados no momento.",find:()=>[...bulkPanel.querySelectorAll(".bulk-quick-panel button")].find(b=>b.textContent.includes("Reiniciar lotes"))},
  {title:"8. Escolha o tipo de preço",text:"Abra este campo para escolher: “Preço específico” encontra um valor exato; “Preço acima de” encontra valores maiores; “Preço abaixo de” encontra valores menores.",find:()=>bulkPanel.querySelector(".bulk-price-mode")},
  {title:"9. Digite o preço",text:"Digite aqui o valor em reais. Exemplo: 0,00 para procurar itens gratuitos. O campo pode ficar vazio se você quiser selecionar sem filtrar por preço.",find:()=>bulkPanel.querySelector(".bulk-price-filter")},
  {title:"10. Selecionar por preço",text:"Este botão marca todos os itens visíveis que correspondem ao critério e ao preço digitado. Diferente dos lotes, não limita a seleção a 25, 50 ou 100.",find:()=>[...bulkPanel.querySelectorAll(".bulk-quick-panel button")].find(b=>b.textContent.includes("Selecionar por preço"))},
  {title:"11. Ordenar os preços",text:"Este botão alterna a ordem da lista: do maior preço para o menor, ou do menor para o maior.",find:()=>[...bulkPanel.querySelectorAll(".bulk-controls button")].find(b=>/preço [↓↑]/i.test(b.textContent))},
  {title:"12. Editar selecionados",text:"Depois de marcar os itens desejados, toque aqui para abrir a edição. Você poderá preencher nome, variação e preço de cada item, ou aplicar o mesmo preço a todos.",find:()=>[...bulkPanel.querySelectorAll(".bulk-controls button")].find(b=>b.textContent.includes("Editar"))},
  {title:"13. Nome, variação e preço",text:"No editor, o nome deve ser escolhido conforme a sugestão correta do Elvebredd. A variação em branco significa Normal. O preço é calculado quando o pet é reconhecido; confira tudo antes de salvar.",find:()=>bulkPanel.querySelector(".bulk-controls button") ,finish:true}
 ];
 function cleanup(){
  if(target){target.classList.remove("bulk-tutorial-target");if(advanceHandler)target.removeEventListener("click",advanceHandler,true);}
  overlay.remove();window.removeEventListener("resize",positionCard);window.removeEventListener("scroll",positionCard,true);
 }
 function positionCard(){
  if(!target||!target.isConnected)return;
  const r=target.getBoundingClientRect(),h=card.offsetHeight||190,w=card.offsetWidth||340;
  const below=window.innerHeight-r.bottom>h+28;
  const top=below?Math.min(window.innerHeight-h-12,r.bottom+16):Math.max(12,r.top-h-16);
  card.style.top=top+"px";card.style.left=Math.max(12,Math.min(window.innerWidth-w-12,r.left+r.width/2-w/2))+"px";
  arrow.textContent=below?"👆":"👇";
 }
 function render(){
  if(target){target.classList.remove("bulk-tutorial-target");if(advanceHandler)target.removeEventListener("click",advanceHandler,true);}
  const s=steps[step];target=s.find?.()||null;
  heading.textContent=s.title;message.textContent=s.text;counter.textContent="Etapa "+(step+1)+" de "+steps.length;
  next.textContent=step===steps.length-1?"Concluir ✓":"Próximo →";
  if(target){
   target.classList.add("bulk-tutorial-target");
   target.scrollIntoView({behavior:"smooth",block:"center",inline:"nearest"});
   if(s.click){
    advanceHandler=()=>{setTimeout(()=>{if(s.after)s.after();if(step<steps.length-1){step++;render();}else cleanup();},180);};
    target.addEventListener("click",advanceHandler,true);
    next.textContent="Toque no botão destacado →";
   }else advanceHandler=null;
  }else{
   message.textContent+=" Se esse botão não estiver disponível, avance para continuar.";
   advanceHandler=null;
  }
  requestAnimationFrame(positionCard);
 }
 next.addEventListener("click",()=>{
  const s=steps[step];
  if(s.click&&target){message.textContent="Primeiro, toque no botão destacado na tela.";return;}
  if(step<steps.length-1){step++;render();}else cleanup();
 });
 close.addEventListener("click",cleanup);
 overlay.addEventListener("click",e=>{if(e.target===overlay){}});
 document.addEventListener("keydown",function esc(e){if(e.key==="Escape"){cleanup();document.removeEventListener("keydown",esc);}});
 document.body.append(overlay);window.addEventListener("resize",positionCard);window.addEventListener("scroll",positionCard,true);render();
}
