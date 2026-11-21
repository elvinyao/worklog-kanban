import { useEffect,useRef,useState } from 'react';
import { api,ApiError,errorText,type Card,type Snapshot } from '../api';
import { draftFrom,isDirty,newJira,newMessage,payloadFrom,reconcileDraft,type Draft,type Fields,type JiraDraft,type MessageDraft } from '../state/drafts';
import {useLanguage} from '../i18n';
import type {MessageKey} from '../i18n/core';
import { Modal } from './Modal';
import { CardLinks } from './Preview';
import {PreviewToolbar} from './PreviewProvider';
import {cardDraft,LocalDraft,object,text,useDraftGuard,useLocalDraft} from './LocalDraft';

function moved<T>(values:T[],index:number,offset:number){const result=[...values];const target=index+offset;if(target>=0&&target<result.length)[result[index],result[target]]=[result[target]!,result[index]!];return result;}

function JiraLinksEditor({fields,change}:{fields:Fields;change:(fields:Fields)=>void}){
 const {t}=useLanguage();const jiras=fields.jiraLinks;
 const total=jiras.reduce((sum,jira)=>sum+jira.mattermostLinks.length,fields.unassignedMattermostLinks.length);
 const setJiras=(jiraLinks:JiraDraft[])=>change({...fields,jiraLinks});
 const setJira=(index:number,value:JiraDraft)=>setJiras(jiras.map((jira,i)=>i===index?value:jira));
 const moveMessage=(source:number|null,index:number,targetId:string)=>{
  const target=jiras.find(jira=>jira.draftId===targetId);if(!target||target.mattermostLinks.length>=20)return;
  const link=source===null?fields.unassignedMattermostLinks[index]:jiras[source]?.mattermostLinks[index];if(!link)return;
  change({...fields,jiraLinks:jiras.map((jira,i)=>({...jira,mattermostLinks:jira.draftId===targetId?[...jira.mattermostLinks,{draftId:link.draftId,url:link.url,description:link.description}]:i===source?jira.mattermostLinks.filter((_,n)=>n!==index):jira.mattermostLinks})),unassignedMattermostLinks:source===null?fields.unassignedMattermostLinks.filter((_,n)=>n!==index):fields.unassignedMattermostLinks});
 };
 const destination=(source:number|null,index:number)=><label className="message-destination">{t(source===null?'card.assignMessage':'card.moveMessageTo')}<select value="" onChange={event=>moveMessage(source,index,event.target.value)}><option value="">{t('card.chooseJira')}</option>{jiras.map((jira,i)=>i!==source&&<option key={jira.draftId} value={jira.draftId} disabled={jira.mattermostLinks.length>=20}>{jira.url||t('card.jiraNumber',{index:i+1})}</option>)}</select></label>;
 const messageFields=(link:MessageDraft,index:number,update:(value:MessageDraft)=>void,readOnly=false)=><><label>{t('card.messageUrl',{index:index+1})}<input required maxLength={2048} readOnly={readOnly} value={link.url} onChange={event=>update({...link,url:event.target.value})} placeholder={t('card.messageUrlPlaceholder')}/></label><label>{t('card.messageDescription',{index:index+1})}<input maxLength={2000} value={link.description} onChange={event=>update({...link,description:event.target.value})} placeholder={t('card.messageDescriptionPlaceholder')}/></label></>;
 return <>
  <div className="section-title"><h3>{t('card.jiraTickets')}</h3></div>
  {jiras.map((jira,index)=><section className="jira-editor" role="group" aria-label={t('card.jiraNumber',{index:index+1})} key={jira.draftId}>
   <div className="jira-editor-heading"><h3>{t('card.jiraNumber',{index:index+1})}</h3><div className="row-actions"><button type="button" disabled={index===0} aria-label={t('card.moveJiraUp',{index:index+1})} onClick={()=>setJiras(moved(jiras,index,-1))}>↑</button><button type="button" disabled={index===jiras.length-1} aria-label={t('card.moveJiraDown',{index:index+1})} onClick={()=>setJiras(moved(jiras,index,1))}>↓</button><button type="button" aria-label={t('card.removeJira',{index:index+1})} onClick={()=>setJiras(jiras.filter((_,i)=>i!==index))}>{t('common.remove')}</button></div></div>
   <label>{t('card.jiraKeyOrUrl')}<input required maxLength={2048} value={jira.url} onChange={event=>setJira(index,{...jira,url:event.target.value})} placeholder={t('card.jiraPlaceholder')}/></label>
   {jira.mattermostLinks.map((link,n)=><div className="link-editor" key={link.draftId}>
    {messageFields(link,n,value=>setJira(index,{...jira,mattermostLinks:jira.mattermostLinks.map((item,i)=>i===n?value:item)}))}
    <div className="row-actions"><button type="button" disabled={n===0} aria-label={t('card.moveMessageUp',{index:n+1})} onClick={()=>setJira(index,{...jira,mattermostLinks:moved(jira.mattermostLinks,n,-1)})}>↑</button><button type="button" disabled={n===jira.mattermostLinks.length-1} aria-label={t('card.moveMessageDown',{index:n+1})} onClick={()=>setJira(index,{...jira,mattermostLinks:moved(jira.mattermostLinks,n,1)})}>↓</button><button type="button" aria-label={t('card.removeMessage',{index:n+1})} onClick={()=>setJira(index,{...jira,mattermostLinks:jira.mattermostLinks.filter((_,i)=>i!==n)})}>{t('common.remove')}</button></div>
    {jiras.length>1&&destination(index,n)}
   </div>)}
   <button type="button" disabled={jira.mattermostLinks.length>=20||total>=100} onClick={()=>setJira(index,{...jira,mattermostLinks:[...jira.mattermostLinks,newMessage()]})}>＋ {t('card.addMessageLink')}</button>
  </section>)}
  <button type="button" disabled={jiras.length>=20} onClick={()=>setJiras([...jiras,newJira()])}>＋ {t('card.addJira')}</button>
  {fields.unassignedMattermostLinks.length>0&&<section className="unassigned-messages" aria-label={t('card.unassignedMessages')}><h3>{t('card.unassignedMessages')}</h3>{fields.unassignedMattermostLinks.map((link,index)=><div className="link-editor" key={link.id}>
   {messageFields(link,index,value=>change({...fields,unassignedMattermostLinks:fields.unassignedMattermostLinks.map((item,i)=>i===index?{...value,id:link.id}:item)}),true)}
   {destination(null,index)}<button type="button" aria-label={t('card.removeMessage',{index:index+1})} onClick={()=>change({...fields,unassignedMattermostLinks:fields.unassignedMattermostLinks.filter((_,i)=>i!==index)})}>{t('common.remove')}</button>
  </div>)}</section>}
 </>;
}

export function CardDialog({card,columnId,snapshot,accept,reload,close,missing=false,onDirtyChange}:{card:Card|undefined;columnId:string;snapshot:Snapshot;accept:(value:Snapshot)=>void;reload:()=>void;close:()=>void;missing?:boolean;onDirtyChange?:(dirty:boolean)=>void}){
 const {t,column:columnLabel}=useLanguage();
 const [draft,setDraft]=useState<Draft>(()=>draftFrom(card??{id:'new',title:'',notes:'',version:0,columnId,position:0,jiraLinks:[],unassignedMattermostLinks:[]}));
 const [saving,setSaving]=useState(false);const [error,setError]=useState<MessageKey|''>('');const [conflict,setConflict]=useState(false);const [closing,setClosing]=useState(false);
 const [target,setTarget]=useState(columnId);
 const pendingCreate=useRef<Parameters<typeof api.createCard>[0]|null>(null),inFlight=useRef(false);
 const [uncertain,setUncertain]=useState(false);
 const [archiveId,setArchiveId]=useState<string>();const [lookup,setLookup]=useState(0);const [copyVisible,setCopyVisible]=useState(false);const gone=missing||!!archiveId;
 const dirty=isDirty(draft)||(!card&&target!==columnId)||uncertain;
 const local=useLocalDraft('card:'+(card?.id??'new'),{draft,target,pending:pendingCreate.current},value=>{
  const data=object(value),restored=cardDraft(data.draft),destination=text(data.target,100);
  let pending:Parameters<typeof api.createCard>[0]|null=null;
  if(!card&&data.pending!==null){const raw=object(data.pending),fields=payloadFrom(restored);pending={requestId:text(raw.requestId,100),columnId:text(raw.columnId,100),title:fields.title,notes:fields.notes,jiraLinks:fields.jiraLinks};if(pending.columnId!==destination)throw new Error('Invalid target');}
  setDraft(restored);setTarget(destination);pendingCreate.current=pending;setUncertain(!!pending);
 });
 const requestCloseDiscard=()=>{if(!saving){local.clear();close();}};
 const requestClose=useDraftGuard({dirty,busy:saving,close:requestCloseDiscard,onDirtyChange,onDirtyClose:()=>setClosing(true)});
 useEffect(()=>{if(!missing||!card)return;const abort=new AbortController();void api.archiveLocation(card.id,abort.signal).then(value=>setArchiveId(value.archiveId)).catch(reason=>{if(!abort.signal.aborted)setError(errorText(reason));});return()=>abort.abort();},[missing,card?.id,lookup]);
 const targetExists=snapshot.columns.some(column=>column.id===target);
 useEffect(()=>{if(card)setDraft(value=>reconcileDraft(value,card));},[card]);
 const field=<K extends keyof Fields>(key:K,value:Fields[K])=>setDraft(previous=>({...previous,fields:{...previous.fields,[key]:value}}));
 async function save(compare=false){
  if(gone||inFlight.current||(!card&&!targetExists&&!pendingCreate.current))return;
  inFlight.current=true;setSaving(true);setError('');
  try{
   const fields=payloadFrom(draft);
   if(!card)pendingCreate.current??={requestId:crypto.randomUUID(),title:fields.title,notes:fields.notes,jiraLinks:fields.jiraLinks,columnId:target};
   local.persist({draft,target,pending:pendingCreate.current});
   const result=card?await api.editCard(card.id,{...fields,expectedVersion:compare?card.version:draft.baseVersion}):await api.createCard(pendingCreate.current!);
   accept(result);local.clear();close();
  }catch(reason){
   setError(errorText(reason));
   if(!card){
    // A rejected replay cannot establish whether an earlier uncertain attempt committed.
    const rejected=!uncertain&&reason instanceof ApiError&&reason.status>=400&&reason.status<500&&reason.status!==408;
    if(rejected)pendingCreate.current=null;
    setUncertain(!rejected);reload();
   }
   if(reason instanceof ApiError&&reason.code==='archived')setArchiveId(reason.archiveId);
   if(card&&reason instanceof ApiError&&reason.status===409){setConflict(true);reload();}
  }
  finally{inFlight.current=false;setSaving(false);}
 }
 const changed=!!card&&card.version!==draft.baseVersion&&isDirty(draft);
 return <Modal title={t(card?'card.details':'card.new')} close={requestClose}>
  <div className="dialog-head"><h2>{t(card?'card.details':'card.new')}</h2><button className="icon" aria-label={t("card.close")} onClick={requestClose} disabled={saving}>×</button></div>
  <form onSubmit={event=>{event.preventDefault();void save();}}>
   <div className="dialog-content">
    <LocalDraft draft={local} busy={saving}/>
    <PreviewToolbar/>
    {gone&&<div className="notice"><strong>{t('archive.archivedDraft')}</strong><div className="row-actions">{archiveId?<a href={'#/archives/'+archiveId}>{t('archive.view')}</a>:<button type="button" onClick={()=>setLookup(value=>value+1)}>{t('sync.refresh')}</button>}<button type="button" onClick={()=>{setCopyVisible(true);void navigator.clipboard?.writeText(JSON.stringify(payloadFrom(draft),null,2)).catch(()=>{});}}>{t('archive.copyDraft')}</button></div>{copyVisible&&<label>{t('archive.draftCopy')}<textarea readOnly rows={6} value={JSON.stringify(payloadFrom(draft),null,2)} onFocus={event=>event.target.select()}/></label>}</div>}
    <fieldset disabled={saving||uncertain}>
     {!card&&<><label>{t("card.column")}<select value={targetExists?target:''} onChange={event=>setTarget(event.target.value)}><option value="" disabled>{t("card.chooseColumn")}</option>{snapshot.columns.map(column=><option key={column.id} value={column.id}>{columnLabel(column)}</option>)}</select></label>{!targetExists&&<p className="notice">{t("card.columnDeleted")}</p>}</>}
     <label>{t("card.sharedTitle")}<input autoFocus required maxLength={200} value={draft.fields.title} onChange={event=>field('title',event.target.value)} placeholder={t("card.titlePlaceholder")}/></label>
     <label>{t("card.sharedNotes")}<textarea rows={7} maxLength={20000} value={draft.fields.notes} onChange={event=>field('notes',event.target.value)} placeholder={t("card.notesPlaceholder")}/></label>
     <JiraLinksEditor fields={draft.fields} change={fields=>setDraft(previous=>({...previous,fields}))}/>
    </fieldset>
    {card&&(card.jiraLinks.length>0||card.unassignedMattermostLinks.length>0)&&<div className="personal-detail"><div className="section-title"><h3>{t("preview.title")}</h3></div><CardLinks card={card} previews/></div>}
    {changed&&<div className="notice"><strong>{t("card.draftPreserved")}</strong><details open={conflict}><summary>{t("card.compareSharedContent")}</summary><p>{t('card.currentTitle',{title:card.title})}</p><pre>{card.notes||t('card.emptyNotes')}</pre><CardLinks card={card}/></details></div>}
    {error&&<p role="alert" className="error">{t(error)}</p>}
    {uncertain&&<p className="notice">{t('card.createUncertain')}</p>}
    {closing&&<div className="notice" role="alert"><p>{t("card.unsavedChanges")}</p><div className="row-actions"><button type="button" disabled={saving} onClick={()=>setClosing(false)}>{t("card.keepEditing")}</button><button type="button" disabled={saving} onClick={requestCloseDiscard}>{t("card.discardAndClose")}</button></div></div>}
   </div>
   <footer className="dialog-footer"><div className="row-actions">{conflict&&changed&&!gone&&<button type="button" disabled={saving} onClick={()=>void save(true)}>{t("card.saveComparedDraft")}</button>}<button type="submit" className="primary" disabled={gone||saving||!draft.fields.title.trim()||(!card&&!targetExists&&!pendingCreate.current)}>{t(saving?'common.saving':card?'card.saveChanges':uncertain?'card.retryCreate':'card.create')}</button></div></footer>
  </form>
 </Modal>;
}
