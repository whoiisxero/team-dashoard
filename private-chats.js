/* Invite-only rooms. Database policies enforce both membership and project access. */
window.createPrivateChats=({getData,navigate,toast})=>{
  const $=id=>document.getElementById(id);
  const el=(tag,text='',cls='')=>{const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;return node;};
  const defaultHost=$('privateChat'),surface=el('div','','private-chat-surface');surface.append(...defaultHost.childNodes);defaultHost.append(surface);
  const active=()=>!!surface.closest('.view.active')&&!surface.closest('[hidden]');
  const log=$('privateChatMessages'),form=$('privateChatForm'),input=$('privateChatText'),card=log.closest('.private-chat-card');
  const history=el('div','','private-chat-history'),dock=el('div','','private-chat-compose'),latest=el('button','Latest messages ↓','button private-chat-latest');
  latest.type='button';latest.id='privateChatLatest';latest.hidden=true;log.tabIndex=0;log.setAttribute('aria-label','Private messages · scroll for earlier messages');log.setAttribute('aria-relevant','additions text');
  history.append(log,latest);dock.append(form);card.append(history,dock);
  const inputHint=el('p','Enter to send · Shift+Enter for a new line','private-chat-input-hint');inputHint.id='privateChatInputHint';dock.append(inputHint);if(matchMedia('(pointer:fine)').matches)input.setAttribute('aria-describedby',inputHint.id);input.rows=1;
  const rendered=new Map();let atLatest=true,unseen=false,savedPosition=null,layoutFrame=null;
  function position(){if(!active()||!log.clientHeight)return savedPosition;const top=log.getBoundingClientRect().top;const node=Array.from(log.children).find(n=>n.dataset.privateMessageId&&n.getBoundingClientRect().bottom>top+2);return {id:node?.dataset.privateMessageId,offset:node?node.getBoundingClientRect().top-top:0,top:log.scrollTop};}
  function restore(view){if(!active()||!log.clientHeight)return;if(atLatest){log.scrollTop=log.scrollHeight;unseen=false;}else if(view){const node=rendered.get(view.id)?.node;if(node)log.scrollTop+=node.getBoundingClientRect().top-log.getBoundingClientRect().top-view.offset;else log.scrollTop=view.top;}savedPosition=position();latest.hidden=atLatest;latest.textContent=unseen?'New messages ↓':'Latest messages ↓';}
  function fit(){if(layoutFrame!==null)return;layoutFrame=requestAnimationFrame(()=>{layoutFrame=null;if(!active())return;
    const view=position(),viewport=window.visualViewport,scale=viewport?.scale||1;
    if(scale===1){const bottom=(viewport?.offsetTop||0)+(viewport?.height||innerHeight),top=surface.getBoundingClientRect().top;
      const gap=Math.max(12,parseFloat(getComputedStyle(surface.closest('.content')).paddingBottom)||12);
      const primary=surface.parentElement===defaultHost;
      const height=primary?Math.max(160,Math.floor(bottom-top-gap)):Math.max(420,Math.min(720,Math.floor((viewport?.height||innerHeight)-100)));
      surface.classList.toggle('is-compact',height<380);if(surface.style.getPropertyValue('--private-chat-height')!==height+'px')surface.style.setProperty('--private-chat-height',height+'px');}
    restore(view);window.dispatchEvent(new Event('quest:private-chat-layout'));
  });}
  function sizeInput(){input.style.height='auto';input.style.height=Math.min(140,Math.max(44,input.scrollHeight))+'px';fit();}
  log.addEventListener('scroll',()=>{if(!active()||!log.clientHeight)return;atLatest=log.scrollHeight-log.scrollTop-log.clientHeight<48;if(atLatest)unseen=false;savedPosition=position();latest.hidden=atLatest;latest.textContent=unseen?'New messages ↓':'Latest messages ↓';},{passive:true});
  latest.onclick=()=>{atLatest=true;restore(null);};input.addEventListener('input',sizeInput);
  input.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.altKey&&!event.isComposing&&(matchMedia('(pointer:fine)').matches||event.ctrlKey||event.metaKey)&&!$('privateChatSend').disabled){event.preventDefault();form.requestSubmit($('privateChatSend'));}});
  log.addEventListener('load',()=>restore(savedPosition),true);log.addEventListener('error',()=>restore(savedPosition),true);
  window.addEventListener('resize',fit);window.visualViewport?.addEventListener('resize',fit);window.visualViewport?.addEventListener('scroll',fit);
  if(typeof ResizeObserver==='function'){const observer=new ResizeObserver(fit);observer.observe(surface);observer.observe(dock);observer.observe(log);}
  function mount(host=defaultHost){
    const view=position();
    if(surface.parentElement!==host)host.append(surface);
    const title=$('privateChatTitle'),tag=host===defaultHost?'H1':'H2';
    if(title.tagName!==tag){const heading=el(tag.toLowerCase(),title.textContent);heading.id=title.id;title.replaceWith(heading);}
    savedPosition=view;fit();
  }
  let owner=null,epoch=0,roomsRequest=0,messagesRequest=0,selection=0,rooms=[],selected=null,messages=[],members=[];
  let ready=false,sending=false,channel=null,poll=null;const deleting=new Set();
  const writable=()=>{const room=rooms.find(r=>r.id===selected);return ['personal','direct'].includes(room?.room_kind)?true:getData().canEditProject?.(room?.project_id)??true;};
  const person=id=>members.find(m=>m.user_id===id)?.display_name||getData().roster.find(m=>m.user_id===id)?.display_name||'Team member';
  const current=(session,uid,id)=>session===epoch&&getData().user?.id===uid&&(!id||id===selected);
  const files=window.createPrivateChatFiles?.({getContext:()=>({db:getData().db,user:getData().user,room:rooms.find(r=>r.id===selected),ready,sending,writable:writable()}),onChange:render});
  const emoji=window.createChatEmojiPicker?.({input,form,getContext:()=>({active:active(),disabled:input.disabled||input.readOnly}),onNotice:toast});
  function renderNav(){const root=$('privateChatNav');root.replaceChildren();$('privateChatNavSection').hidden=!rooms.length;
    for(const room of rooms){const button=el('button',room.name);button.type='button';button.dataset.privateChat=room.id;window.QuestNavigation?.decorate(button,'room',room.name,room.id);button.classList.toggle('active',selected===room.id&&active());button.onclick=()=>void open(room.id);root.append(button);}}
  function render(){const room=rooms.find(r=>r.id===selected);$('privateChatTitle').textContent=room?.name||'Private chat';
    const project=getData().projects.find(p=>p.id===room?.project_id);
    $('privateChatParticipants').textContent=room?`${['personal','direct'].includes(room.room_kind)?'Private conversation':project?.name||'Project'} · ${members.map(m=>person(m.user_id)).join(' & ')||'Checking participants…'}`:'Choose a conversation from Private chats.';
    $('privateChatSend').disabled=!ready||sending||!writable();$('privateChatText').disabled=!ready||sending||!writable();
    files?.sync(messages);
    emoji?.sync();
    const view=position(),root=log,previous=new Set(rendered.keys()),visibleIds=new Set(messages.map(m=>m.id));
    for(const [id,entry] of rendered)if(!visibleIds.has(id)){entry.node.remove();rendered.delete(id);}
    root.querySelector('.empty')?.remove();
    for(const [index,message] of messages.entries()){
      const signature=JSON.stringify([message,person(message.user_id),message.user_id===getData().user?.id,writable(),deleting.has(message.id)]);let entry=rendered.get(message.id);
      if(!entry||entry.signature!==signature){const post=el('article','','post private-chat-message'+(message.user_id===getData().user?.id?' is-mine':' is-theirs'));post.dataset.privateMessageId=message.id;const head=el('div','','post-head');head.append(el('b',person(message.user_id)));
      const time=el('time',new Date(message.created_at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}));time.dateTime=message.created_at;head.append(time);
      if(message.user_id===getData().user?.id&&writable()){const remove=el('button',deleting.has(message.id)?'Deleting…':'Delete','button');remove.type='button';remove.disabled=deleting.has(message.id);remove.onclick=()=>void removeMessage(message.id);head.append(remove);}
      post.append(head,el('div',message.body,'post-body private-message-body'));files?.decorate(post,message);if(entry)entry.node.replaceWith(post);entry={node:post,signature};rendered.set(message.id,entry);}
      if(root.children[index]!==entry.node)root.insertBefore(entry.node,root.children[index]||null);
    }
    if(ready&&!messages.length)root.append(el('p','No messages yet. Start your private conversation.','empty'));
    if(previous.size&&messages.some(message=>!previous.has(message.id))&&!atLatest)unseen=true;restore(view);renderNav();fit();
  }
  function clearSelected(){emoji?.reset();files?.reset();delete $('privateChatForm').dataset.appSaving;selection++;messagesRequest++;selected=null;messages=[];members=[];ready=false;sending=false;deleting.clear();$('privateChatText').value='';rendered.clear();log.replaceChildren();atLatest=true;unseen=false;savedPosition=null;latest.hidden=true;sizeInput();
    if(channel)getData().db?.removeChannel(channel);channel=null;mount();render();}
  async function loadMessages(){const uid=getData().user?.id,id=selected;if(!uid||!id)return;const session=epoch,request=++messagesRequest;
    try{const [items,participants]=await Promise.all([
      getData().db.from('private_chat_messages').select('*').eq('room_id',id).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(100),
      getData().policy?.personal_workspace_ready?getData().db.rpc('private_chat_participants',{chat_id:id}):getData().db.from('private_chat_members').select('room_id,user_id').eq('room_id',id)
    ]);if(!current(session,uid,id)||request!==messagesRequest)return;if(items.error||participants.error)throw items.error||participants.error;
      if(!(participants.data||[]).some(m=>m.user_id===uid)){clearSelected();$('privateChatStatus').textContent='This conversation is no longer available to your account.';navigate('overview');return;}
      messages=window.QuestDirectory.rows(items.data).reverse();members=window.QuestDirectory.rows(participants.data);ready=true;$('privateChatStatus').textContent='Only invited participants can read this conversation · latest 100 messages.';render();
    }catch{if(current(session,uid,id)&&request===messagesRequest){ready=false;messages=[];members=[];render();$('privateChatStatus').textContent='Could not load this conversation. Press Refresh to retry. Your unsent message is still here.';}}
  }
  async function refreshRooms(){if(navigator.onLine===false)return;const uid=getData().user?.id;if(!uid)return;if(owner!==uid){reset();owner=uid;}
    const session=epoch,request=++roomsRequest;
    try{let result=await getData().db.from('private_chat_rooms').select('id,name,project_id,room_key,created_by,room_kind,personal_owner_id').order('created_at');if(['42703','PGRST204'].includes(result.error?.code))result=await getData().db.from('private_chat_rooms').select('id,name,project_id,room_key,created_by').order('created_at');if(!current(session,uid)||request!==roomsRequest)return;if(result.error)throw result.error;
      const oldRoomIds=rooms.map(room=>room.id).sort().join(',');rooms=window.QuestDirectory.rows(result.data).filter(room=>room.id&&room.name&&(['personal','direct'].includes(room.room_kind)||getData().projects.some(p=>p.id===room.project_id)));renderNav();if(oldRoomIds!==rooms.map(room=>room.id).sort().join(','))window.dispatchEvent(new Event('quest:private-access-changed'));
      if(selected&&!rooms.some(r=>r.id===selected)){const wasActive=active();clearSelected();$('privateChatStatus').textContent='This conversation is no longer available to your account.';if(wasActive)navigate('overview');}
      else if(selected&&active())await loadMessages();
      if(!poll)poll=setInterval(()=>{if(!document.hidden)void refreshRooms();},30000);
    }catch{if(current(session,uid)&&request===roomsRequest){rooms=[];clearSelected();window.dispatchEvent(new Event('quest:private-access-changed'));$('privateChatStatus').textContent='Private chats could not be loaded. Ask the owner to finish setup, or press Refresh to retry.';}}
  }
  async function open(id,options={}){if(!rooms.some(r=>r.id===id))await refreshRooms();if(!rooms.some(r=>r.id===id)){toast('This private chat is not available to your account.');return;}
    const wasActive=active(),oldHost=surface.parentElement;
    if(selected!==id){clearSelected();selected=id;$('privateChatStatus').textContent='Loading your private conversation…';render();const session=epoch;
      if(getData().db.channel){channel=getData().db.channel(`private-chat-${id}`).on('postgres_changes',{event:'*',schema:'public',table:'private_chat_messages',filter:`room_id=eq.${id}`},()=>{if(session===epoch&&selected===id)void loadMessages();}).subscribe();}}
    const embedded=options.host?.isConnected&&options.host.closest('.view')?.id===options.view;
    mount(embedded?options.host:defaultHost);const route=embedded?options.view:'privateChat';
    if(!$(route).classList.contains('active'))navigate(route);if(!embedded&&(!wasActive||oldHost!==defaultHost))window.scrollTo(0,0);fit();restore(savedPosition);renderNav();await loadMessages();
  }
  $('privateChatForm').onsubmit=async event=>{event.preventDefault();const body=$('privateChatText').value.trim(),uid=getData().user?.id,id=selected,session=epoch,version=selection;
    emoji?.close();
    if((!body&&!files?.hasFiles())||body.length>4000||!uid||!id||!ready||sending||!writable())return;sending=true;$('privateChatForm').dataset.appSaving='true';render();
    try{if(files?.hasFiles())await files.send(body);else{const {error}=await getData().db.from('private_chat_messages').insert({room_id:id,user_id:uid,body});if(error)throw error;}
      if(!current(session,uid,id)||version!==selection)return;$('privateChatText').value='';atLatest=true;sizeInput();await loadMessages();
    }catch(error){if(current(session,uid,id)&&version===selection)$('privateChatStatus').textContent=error?.message||'Could not send. Your message is still here; please try again.';}
    finally{if(current(session,uid,id)&&version===selection){sending=false;delete $('privateChatForm').dataset.appSaving;render();}}
  };
  async function removeMessage(id){const record=messages.find(m=>m.id===id),uid=getData().user?.id,room=selected,session=epoch,version=selection;
    if(!uid||!writable()||record?.user_id!==uid||deleting.has(id)||!confirm('Delete this private message? This cannot be undone.'))return;deleting.add(id);render();
    try{const result=await getData().db.from('private_chat_messages').delete().eq('id',id).eq('room_id',room).eq('user_id',uid).select('id').maybeSingle();if(result.error)throw result.error;if(!result.data)throw new Error('Message could not be deleted. Refresh to check your access.');
      if(current(session,uid,room)&&version===selection){await files?.deleted(record);if(!current(session,uid,room)||version!==selection)return;toast('Message deleted');await loadMessages();}
    }catch(error){if(current(session,uid,room)&&version===selection)$('privateChatStatus').textContent=error?.message||'Could not delete this message. Please retry.';}
    finally{if(current(session,uid,room)&&version===selection){deleting.delete(id);render();}}
  }
  function reset(){epoch++;roomsRequest++;owner=null;rooms=[];if(poll)clearInterval(poll);poll=null;clearSelected();$('privateChatStatus').textContent='Private conversations are visible only to invited participants.';}
  $('privateChatRefresh').onclick=()=>void refreshRooms();
  window.addEventListener('focus',()=>{if(owner)void refreshRooms();});
  render();return {refreshRooms,open,reset,hasRoom:id=>rooms.some(room=>room.id===id),get rooms(){return rooms.map(r=>({...r}));}};
};
