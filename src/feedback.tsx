import {createContext,useContext,useEffect,useMemo,useState} from 'react'
import type {FormEvent,ReactNode} from 'react'
import {Check,Clipboard,Download,MessageSquarePlus,Trash2,X} from 'lucide-react'
import {useLanguage} from './i18n'

export type FeedbackStatus='Draft'|'Approved'|'Resolved'
export type FeedbackType='KPI'|'Chart'
export type FeedbackItem={id:string;page:string;target:string;type:FeedbackType;text:string;status:FeedbackStatus;createdAt:string}

type FeedbackContextValue={
  comments:FeedbackItem[]
  add:(item:Omit<FeedbackItem,'id'|'status'|'createdAt'>)=>void
  setStatus:(id:string,status:FeedbackStatus)=>void
  remove:(id:string)=>void
}

const STORAGE_KEY='vnf-ids-review-comments-v1'
const FeedbackContext=createContext<FeedbackContextValue>({comments:[],add:()=>{},setStatus:()=>{},remove:()=>{}})

export function FeedbackProvider({children}:{children:ReactNode}){
  const [comments,setComments]=useState<FeedbackItem[]>(()=>{
    try{const saved=localStorage.getItem(STORAGE_KEY);return saved?JSON.parse(saved) as FeedbackItem[]:[]}catch{return []}
  })
  useEffect(()=>{localStorage.setItem(STORAGE_KEY,JSON.stringify(comments))},[comments])
  const value=useMemo<FeedbackContextValue>(()=>({
    comments,
    add:item=>setComments(items=>[...items,{...item,id:crypto.randomUUID(),status:'Draft',createdAt:new Date().toISOString()}]),
    setStatus:(id,status)=>setComments(items=>items.map(item=>item.id===id?{...item,status}:item)),
    remove:id=>setComments(items=>items.filter(item=>item.id!==id))
  }),[comments])
  return <FeedbackContext.Provider value={value}>{children}</FeedbackContext.Provider>
}

export const useFeedback=()=>useContext(FeedbackContext)

export function CommentButton({page,target,type}:{page:string;target:string;type:FeedbackType}){
  const {tx}=useLanguage()
  const {comments,add}=useFeedback()
  const [open,setOpen]=useState(false)
  const [text,setText]=useState('')
  const [error,setError]=useState('')
  const count=comments.filter(item=>item.page===page&&item.target===target&&item.type===type&&item.status!=='Resolved').length
  const submit=(event:FormEvent)=>{
    event.preventDefault()
    if(!text.trim()){setError(tx('Write a comment before saving.'));return}
    add({page,target,type,text:text.trim()});setText('');setError('');setOpen(false)
  }
  return <span className="comment-control">
    <button type="button" className="comment-button" aria-label={`${tx('Comment on')} ${tx(target)}`} aria-expanded={open} onClick={()=>setOpen(value=>!value)}><MessageSquarePlus size={15}/>{count>0&&<i>{count}</i>}</button>
    {open&&<form className="comment-popover" onSubmit={submit}><div><strong>{tx('Add review comment')}</strong><button type="button" className="icon-button" aria-label={tx('Close comment')} onClick={()=>setOpen(false)}><X size={15}/></button></div><small>{tx(type)} · {tx(target)}</small><label><span>{tx('Comment')}</span><textarea rows={4} autoFocus value={text} onChange={event=>{setText(event.target.value);setError('')}} placeholder={tx('Describe the change you want…')}/></label>{error&&<p role="alert">{error}</p>}<button className="button primary">{tx('Save as draft')}</button></form>}
  </span>
}

const brief=(comments:FeedbackItem[])=>['# VNF IDS approved feedback','',...comments.flatMap((item,index)=>[`${index+1}. ${item.page} · ${item.type} · ${item.target}`,`   ${item.text}`,''])].join('\n')

export function FeedbackReview({notify}:{notify:(message:string)=>void}){
  const {tx}=useLanguage()
  const {comments,setStatus,remove}=useFeedback()
  const [filter,setFilter]=useState<'All'|FeedbackStatus>('All')
  const shown=comments.filter(item=>filter==='All'||item.status===filter)
  const approved=comments.filter(item=>item.status==='Approved')
  const copy=async()=>{
    if(!approved.length){notify(tx('Approve at least one comment first.'));return}
    try{await navigator.clipboard.writeText(brief(approved));notify(tx('Approved feedback copied.'))}catch{notify(tx('Copy failed. Download the brief instead.'))}
  }
  const download=()=>{
    if(!approved.length){notify(tx('Approve at least one comment first.'));return}
    const url=URL.createObjectURL(new Blob([brief(approved)],{type:'text/markdown;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download='vnf-ids-approved-feedback.md';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notify(tx('Approved feedback downloaded.'))
  }
  return <div className="feedback-review">
    <div className="feedback-note"><MessageSquarePlus size={18}/><p><strong>{tx('Comments are saved in this browser.')}</strong><span>{tx('Approve the comments you want implemented, then copy or download one consolidated brief.')}</span></p></div>
    <div className="feedback-toolbar"><label><span>{tx('Show')}</span><select value={filter} onChange={event=>setFilter(event.target.value as 'All'|FeedbackStatus)}><option value="All">{tx('All')}</option><option value="Draft">{tx('Draft')}</option><option value="Approved">{tx('Approved')}</option><option value="Resolved">{tx('Resolved')}</option></select></label><div><button className="button secondary" onClick={copy}><Clipboard size={15}/>{tx('Copy approved')}</button><button className="button primary" onClick={download}><Download size={15}/>{tx('Download brief')}</button></div></div>
    {shown.length?<div className="feedback-list">{shown.map(item=><article key={item.id}><header><div><span>{tx(item.page)} · {tx(item.type)}</span><strong>{tx(item.target)}</strong></div><span className={`feedback-status ${item.status.toLowerCase()}`}>{tx(item.status)}</span></header><p>{item.text}</p><footer><time>{new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(item.createdAt))}</time><div>{item.status!=='Approved'&&<button className="button secondary" onClick={()=>setStatus(item.id,'Approved')}><Check size={14}/>{tx('Approve')}</button>}{item.status!=='Resolved'&&<button className="button secondary" onClick={()=>setStatus(item.id,'Resolved')}>{tx('Resolve')}</button>}{item.status==='Resolved'&&<button className="button secondary" onClick={()=>setStatus(item.id,'Draft')}>{tx('Reopen')}</button>}<button className="icon-button" aria-label={tx('Delete comment')} onClick={()=>remove(item.id)}><Trash2 size={15}/></button></div></footer></article>)}</div>:<div className="feedback-empty"><MessageSquarePlus size={24}/><strong>{tx('No comments in this view')}</strong><p>{tx('Use the comment icon on any KPI or chart to add feedback.')}</p></div>}
  </div>
}
