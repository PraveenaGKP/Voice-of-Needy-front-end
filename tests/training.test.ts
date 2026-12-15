import assert from 'node:assert/strict'
import {test} from 'node:test'
import {newPerson,seed} from '../src/data.ts'
import type {AttendanceMark,Batch,Store} from '../src/data.ts'
import {attendanceDraft,droppedOutAt,rosterFor,saveAttendance} from '../src/training.ts'
import {nextRegistrationId,registrationValue} from '../src/registration.ts'
import {attendance} from '../src/metrics.ts'

const batch:Batch={id:'BT-2611-2',centre:'Hesaraghatta',project:'Project Udaan',start:'2026-11-01',end:'2026-12-30',seats:20,sessions:[],events:[]}
const fixture=():Store=>({people:['C-1','C-2','C-3'].map((id,i)=>({...newPerson(id,'2026-10-01'),key:'K'+i,batch:batch.id,enrolled:batch.start})),batches:[batch],employers:[],placementAttempts:[],threshold:12})
const p:AttendanceMark={status:'P'}
const a:AttendanceMark={status:'A'}
const d:AttendanceMark={status:'D',reason:'Travel constraints'}
const save=(store:Store,day:number|null,date:string,marks:Record<string,AttendanceMark>)=>saveAttendance(store,batch.id,{day,date,marks},'2026-12-31')

test('Batch attendance validates all marks, carries dropout, records re-entry and replaces a saved day',()=>{
  const store=fixture()
  assert.throws(()=>save(store,1,'2026-11-01',{K0:p,K1:a}),/each candidate/)
  assert.throws(()=>save(store,1,'2026-11-01',{K0:p,K1:a,K2:{status:'D'}}),/reason/)
  assert.throws(()=>save(store,1,'2026-11-01',{K0:p,K1:a,K2:{status:'D',reason:'Other'}}),/reason/)
  let next=save(store,1,'2026-11-01',{K0:p,K1:a,K2:d})
  const draft=attendanceDraft(next.batches[0],2,rosterFor(next,batch.id))
  assert.deepEqual(draft.marks.K2,{...d,inherited:true})
  next=save(next,2,'2026-11-02',{K0:p,K1:a,K2:draft.marks.K2})
  assert.equal(attendance(next.people[2],'2026-11-02'),null)
  assert.throws(()=>save(next,3,'2026-11-03',{K0:p,K1:a,K2:p}),/re-entry/)
  next=save(next,3,'2026-11-03',{K0:p,K1:a,K2:{...p,reentry:true}})
  assert.equal(droppedOutAt(next.people[2],'2026-11-02'),true)
  assert.equal(droppedOutAt(next.people[2],'2026-11-03'),false)
  assert.deepEqual(next.people[2].trainingMovements?.map(move=>move.kind),['dropout','reentry'])
  next=save(next,1,'2026-11-01',{K0:p,K1:a,K2:p})
  assert.equal(next.batches[0].attendanceSheets?.length,3)
  assert.deepEqual(next.people[2].trainingMovements,[])
  assert.equal(attendanceDraft(next.batches[0],2,rosterFor(next,batch.id)).marks.K2,undefined)
})

test('Holiday leaves percentages unchanged, rejects collisions and Day 45 completes non-dropouts',()=>{
  let next=save(fixture(),1,'2026-11-01',{K0:p,K1:a,K2:p})
  const before=next.people.map(person=>attendance(person,'2026-12-31'))
  next=save(next,null,'2026-11-02',{})
  assert.deepEqual(next.people.map(person=>attendance(person,'2026-12-31')),before)
  assert.throws(()=>save(next,null,'2026-11-01',{}),/same date/)
  assert.throws(()=>save(next,2,'2026-11-02',{K0:p,K1:a,K2:p}),/same date/)
  next=save(next,45,'2026-12-15',{K0:p,K1:a,K2:d})
  assert.deepEqual(next.people.map(person=>person.trained),['2026-12-15','2026-12-15',''])
  next=save(next,45,'2026-12-15',{K0:d,K1:a,K2:p})
  assert.deepEqual(next.people.map(person=>person.trained),['','2026-12-15','2026-12-15'])
})

test('Demo registration migration preserves unique Candidate IDs and assigns stable batch numbers',()=>{
  const people=seed().people
  const registrations=people.filter(person=>person.registration?.registrationId).map(registrationValue)
  assert.equal(new Set(registrations).size,registrations.length)
  assert.ok(registrations.every(id=>/^202[456]-(BLN|HES|MYS|HUB)-\d{4}-\d-\d{3}$/.test(id)))
  assert.deepEqual(seed().people.map(registrationValue),people.map(registrationValue))
  assert.equal(nextRegistrationId([],batch,'2026-11-01'),'2026-HES-2611-2-001')
  assert.equal(nextRegistrationId([],batch,'2027-01-01',['2026-HES-2611-2-001']),'2027-HES-2611-2-002')
})
