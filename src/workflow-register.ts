import type {Store} from './data.ts'
import {identityLock} from './registration.ts'
import type {RegisterState} from './mobilisation-register.ts'
import {DEMO_USER,indiaDate,readRegister} from './mobilisation-register.ts'

export const entryTypes={
  attendance:'Attendance',completion:'Session / module completion',batch:'Batch created',enrollment:'Candidate enrolled',
  readiness:'Readiness updated',placement:'Placement',followup:'Follow-up',employer:'Employer added',
} as const
export type WorkflowKind=keyof typeof entryTypes
export type WorkflowPage='Training'|'Employment Readiness'|'Placement & Retention'|'Employers'
export const workflowPages:Record<WorkflowKind,WorkflowPage>={
  attendance:'Training',completion:'Training',batch:'Training',enrollment:'Training',readiness:'Employment Readiness',
  placement:'Placement & Retention',followup:'Placement & Retention',employer:'Employers',
}
export type RecordRef={kind:WorkflowKind;id:string}
export type SavedDetails={values:Record<string,string>;sessions?:string[];eventId?:string;placementBefore?:PlacementState}
export type PlacementState=Pick<Store['people'][number],'employer'|'vacancy'|'role'|'interview'|'interviewResult'|'offer'|'joining'|'verified'|'salary'|'nextFollow'>
export type SummaryPart=string|{label:string;value:string|number}
export type RegisterEntry={
  id:string;record:RecordRef;page:WorkflowPage;day:string;at:string;by:string;type:string;name:string;publicId:string;
  details:SummaryPart[];edited?:{at:string;by:string};
}
export type WorkflowChange={
  store:Store;record:RecordRef;name:string;publicId:string;summary:SummaryPart[];changed:string[];
  saved?:SavedDetails;editing:boolean;
}

const entityTables=['people','batches','employers','placementAttempts'] as const
type EntityTable=typeof entityTables[number]
type Entity=Store[EntityTable][number]
type Patch={key:string;table:EntityTable;id:string;fields:Partial<Entity>}
const entityId=(item:Entity)=>'key' in item?item.key:item.id
const recordKey=({kind,id}:RecordRef)=>kind+':'+id

export function applyWorkflowPatches(store:Store,patches:Patch[]):Store{
  const result={...store}
  for(const table of entityTables){
    const items=patches.filter(patch=>patch.table===table)
    if(!items.length)continue
    const updates=new Map(items.map(patch=>[patch.id,patch.fields]))
    const rows=store[table].map(item=>{
      const key=entityId(item), patch=updates.get(key)
      updates.delete(key)
      return patch?{...item,...patch}:item
    })
    Object.assign(result,{[table]:[...rows,...updates.values()]})
  }
  return result
}

function changesBetween(before:Store,after:Store):Patch[]{
  const changes:Patch[]=[]
  for(const table of entityTables){
    if(before[table]===after[table])continue
    const previous=new Map(before[table].map(row=>[entityId(row),row]))
    for(const row of after[table]){
      const id=entityId(row), old=previous.get(id)
      if(row===old)continue
      const fields=old?Object.fromEntries(Object.entries(row).filter(([key,value])=>value!==(old as unknown as Record<string,unknown>)[key])):row
      if(Object.keys(fields).length)changes.push({key:table+':'+id,table,id,fields})
    }
  }
  return changes
}

export function registerEntry(change:WorkflowChange,today: RegisterEntry|undefined,source:RegisterEntry|undefined,now=new Date()):RegisterEntry{
  const at=now.toISOString(), day=indiaDate(now), page=workflowPages[change.record.kind]
  const previous=source??today
  if(previous)return {...previous,name:change.name,publicId:change.publicId,record:change.record,details:change.changed.length?change.changed:change.summary,edited:{at,by:DEMO_USER}}
  const kind=change.record.kind
  const type=change.editing?(kind==='employer'?'Employer edited':kind==='readiness'?entryTypes.readiness:'Edited'):entryTypes[kind]
  return {id:crypto.randomUUID(),record:change.record,page,at,day,by:DEMO_USER,type,name:change.name,publicId:change.publicId,
    details:change.editing&&change.changed.length?change.changed:change.summary,
    ...(change.editing?{edited:{at,by:DEMO_USER}}:{}),
  }
}

let database:Promise<IDBDatabase>|undefined
function openDatabase(){
  return database??=new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('vnf-ids-workflow-register',1)
    request.onupgradeneeded=()=>{
      const db=request.result
      db.createObjectStore('records')
      db.createObjectStore('patches',{keyPath:'key'})
      db.createObjectStore('state')
      const entries=db.createObjectStore('entries',{keyPath:'id'})
      entries.createIndex('pageDay',['page','day'])
      entries.createIndex('recordDay',['record.kind','record.id','day'])
    }
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(Error('The register could not be opened.'))
    request.onblocked=()=>reject(Error('The register could not be opened.'))
  }).catch(error=>{database=undefined;throw error})
}
function read<T>(request:IDBRequest<T>):Promise<T>{
  return new Promise((resolve,reject)=>{
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(Error('The register could not be opened.'))
  })
}
export async function loadWorkflow(){
  const db=await openDatabase(), tx=db.transaction(['patches','state'])
  const [patches,revision]=await Promise.all([read<Patch[]>(tx.objectStore('patches').getAll()),read<number|undefined>(tx.objectStore('state').get('revision'))])
  return {patches,revision:revision??0}
}

export async function verifyWorkflowRevision(visible:number){
  const db=await openDatabase()
  const revision=await read<number|undefined>(db.transaction('state').objectStore('state').get('revision'))
  if((revision??0)!==visible)throw Error('Records changed in another tab. Reload to use the latest version.')
}

export async function backupCandidateLifecycle(register:RegisterState,patches:Patch[]){
  const db=await openDatabase(), tx=db.transaction('state','readwrite')
  const state=tx.objectStore('state')
  if(!await read(state.get('candidate-lifecycle-backup')))await read(state.put({register,patches},'candidate-lifecycle-backup'))
}

export async function loadSavedDetails(record:RecordRef){
  const db=await openDatabase()
  return read<SavedDetails|undefined>(db.transaction('records').objectStore('records').get(recordKey(record)))
}

export async function pageEntries(page:WorkflowPage,first:string,last:string){
  const db=await openDatabase()
  const range=IDBKeyRange.bound([page,first],[page,last])
  const rows=await read<RegisterEntry[]>(db.transaction('entries').objectStore('entries').index('pageDay').getAll(range))
  return rows.sort((a,b)=>b.at.localeCompare(a.at))
}

export async function saveWorkflow(store:Store,revision:number,update:(store:Store)=>WorkflowChange,source?:RegisterEntry,register?:RegisterState){
  if(!register)return writeWorkflow(store,revision,update,source)
  if(!navigator.locks)throw Error('This browser cannot safely save candidate records.')
  return navigator.locks.request(identityLock,()=>{
    if(JSON.stringify(readRegister())!==JSON.stringify(register))throw Error('Records changed in another tab. Reload to use the latest version.')
    return writeWorkflow(store,revision,update,source)
  })
}

async function writeWorkflow(store:Store,revision:number,update:(store:Store)=>WorkflowChange,source?:RegisterEntry){
  const db=await openDatabase()
  const tx=db.transaction(['entries','records','patches','state'],'readwrite')
  const patches=tx.objectStore('patches'), state=tx.objectStore('state'), records=tx.objectStore('records'), entries=tx.objectStore('entries')
  const done=new Promise<void>((resolve,reject)=>{
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(Error('The record could not be saved. Try again.'))
  })
  void done.catch(()=>{})
  try{
    const currentRevision=(await read<number|undefined>(state.get('revision')))??0
    if(currentRevision!==revision)throw Error('Records changed in another tab. Reload to use the latest version.')
    const change=update(store)
    const now=new Date()
    const today=await read<RegisterEntry|undefined>(entries.index('recordDay').get([change.record.kind,change.record.id,indiaDate(now)]))
    const opened=source?await read<RegisterEntry|undefined>(entries.get(source.id)):undefined
    if(source&&!opened)throw Error('The register entry is unavailable.')
    const entry=registerEntry(change,today,opened,now)
    const diffs=changesBetween(store,change.store)
    await Promise.all(diffs.map(async patch=>{
      const old=await read<Patch|undefined>(patches.get(patch.key))
      patches.put({...patch,fields:{...old?.fields,...patch.fields}})
    }))
    entries.put(entry)
    if(change.saved)records.put(change.saved,recordKey(change.record))
    state.put(currentRevision+1,'revision')
    await done
    return {store:change.store,revision:currentRevision+1,enrollmentId:change.record.kind==='enrollment'&&!change.editing?change.publicId:undefined}
  }catch(error){
    try{tx.abort()}catch{/* Already completed or aborted. */}
    throw error
  }
}
