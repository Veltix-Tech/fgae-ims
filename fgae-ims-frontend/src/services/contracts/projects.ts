import type {Identity} from './auth'
import {AreaError,canCreateArea,validateArea,type AreaInput} from './areas'
import {mapPortfolio,type ProjectRow} from './portfolio'
export const canReadProjects=(i:Identity)=>canCreateArea(i)||i.accountState==='ACTIVE'&&!i.mustChangePassword&&i.grants.some(g=>g.role==='PROJECT_MANAGER'&&g.scope.kind==='project'&&!!g.scope.id)
export const canReadProjectRecord=(i:Identity,id:string)=>canReadProjects(i)&&(canCreateArea(i)||i.grants.some(g=>g.role==='PROJECT_MANAGER'&&g.scope.kind==='project'&&g.scope.id===id))
export const canCreateProject=canCreateArea
export const projectStates=['PLANNED','ACTIVE','COMPLETED','CANCELLED'] as const
export interface ProjectMetadata {id:string;code:string;name:string;description:string;startDate:string;endDate:string;state:ProjectRow['state'];version:number;createdAt:string;history:{id:string;actorId:string;actor:string;at:string;reason:string}[]}
export interface ProjectInput extends AreaInput {startDate:string;endDate:string}
export interface ProjectRecord extends ProjectMetadata {summary:ProjectRow}
export interface ProjectSnapshot {identity:Identity;ownerId:string;complete:true;generatedAt:string;records:ProjectRecord[]}
export interface ProjectDetail extends ProjectSnapshot {record:ProjectRecord;people:{id:string;name:string;workIds:string[]}[];evidence:{id:string;workId:string;volunteerId:string;date:string;attendance:'PRESENT'|'ABSENT';verification:'PENDING'|'VERIFIED'|'REJECTED';available:boolean}[];budgets:{id:string;title:string;availableMinor:number}[]}
export interface ProjectService {load(signal?:AbortSignal):Promise<ProjectSnapshot>;detail(id:string,signal?:AbortSignal):Promise<ProjectDetail>;create(input:ProjectInput,signal?:AbortSignal):Promise<{identity:Identity;record:ProjectRecord;replayed:boolean}>}
export const validProjectDate=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v&&v>='1900-01-01'&&v<='9999-12-31'
export function validateProject(input:ProjectInput){const base=validateArea(input);if(!validProjectDate(input.startDate)||!validProjectDate(input.endDate)||input.endDate<input.startDate||!base.description)throw new AreaError('VALIDATION');return {...base,startDate:input.startDate,endDate:input.endDate}}
const text=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()
const instant=(v:unknown)=>text(v)&&/^\d{4}-\d{2}-\d{2}T/.test(v)&&Number.isFinite(Date.parse(v))
function rows<T extends {id:string}>(v:T[]):boolean{return Array.isArray(v)&&v.every(r=>r&&text(r.id))&&new Set(v.map(r=>r.id)).size===v.length}
const fail=():never=>{throw new AreaError('INVALID_RESPONSE')}
export function mapProjects(value:unknown,identity:Identity):ProjectSnapshot{
 const d=value as ProjectSnapshot
 if(!canReadProjects(identity)||!d||d.ownerId!==identity.id||d.complete!==true||!instant(d.generatedAt)||!rows(d.records))return fail()
 const codes=new Set<string>()
 for(const r of d.records){if(!canReadProjectRecord(identity,r.id)||!text(r.code)||!/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(r.code)||codes.has(r.code)||!text(r.name)||r.name.length>120||typeof r.description!=='string'||r.description.length>1000||!validProjectDate(r.startDate)||!validProjectDate(r.endDate)||r.startDate>r.endDate||!projectStates.includes(r.state)||!Number.isSafeInteger(r.version)||r.version<1||!instant(r.createdAt)||!rows(r.history)||!r.summary||r.summary.id!==r.id||r.summary.name!==r.name||r.summary.state!==r.state)return fail();codes.add(r.code)
  const localDate=(v:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Addis_Ababa',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v))
  if(!instant(r.summary.startAt)||!instant(r.summary.endAt)||localDate(r.summary.startAt)!==r.startDate||localDate(r.summary.endAt)!==r.endDate)return fail()
  for(const h of r.history)if(!text(h.actorId)||!text(h.actor)||!instant(h.at)||!text(h.reason))return fail()
 }
 try{mapPortfolio({ownerId:identity.id,kind:'project-manager',complete:true,generatedAt:d.generatedAt,projects:d.records.map(r=>r.summary),memberships:[],users:[]},identity,'project-manager')}catch{return fail()}
 return {...d,identity}
}
export function mapProjectDetail(value:unknown,identity:Identity,id:string):ProjectDetail{
 const d=value as ProjectDetail;const snapshot=mapProjects(d,identity)
 if(snapshot.records.length!==1||snapshot.records[0]?.id!==id||!d.record||JSON.stringify(d.record)!==JSON.stringify(snapshot.records[0])||!rows(d.people)||!rows(d.evidence)||!rows(d.budgets))return fail()
 const work=d.record.summary.work;const expected=new Set(work.flatMap(w=>w.volunteerIds))
 for(const p of d.people)if(!text(p.name)||Object.keys(p).some(k=>!['id','name','workIds'].includes(k))||!expected.has(p.id)||!Array.isArray(p.workIds)||new Set(p.workIds).size!==p.workIds.length||p.workIds.length!==work.filter(w=>w.volunteerIds.includes(p.id)).length||p.workIds.some(w=>!work.some(r=>r.id===w&&r.volunteerIds.includes(p.id))))return fail()
 if(d.people.length!==expected.size)return fail()
 for(const e of d.evidence){const w=work.find(w=>w.id===e.workId);if(!w||!w.volunteerIds.includes(e.volunteerId)||!validProjectDate(e.date)||!['PRESENT','ABSENT'].includes(e.attendance)||!['PENDING','VERIFIED','REJECTED'].includes(e.verification)||typeof e.available!=='boolean'||!w.attendance.some(a=>a.id===e.id&&a.verification===e.verification))return fail()}
 if(d.evidence.length!==work.reduce((n,w)=>n+w.attendance.length,0))return fail()
 for(const b of d.budgets)if(!text(b.title)||!Number.isSafeInteger(b.availableMinor)||b.availableMinor<0)return fail()
 if(d.budgets.reduce((n,b)=>n+b.availableMinor,0)!==d.record.summary.availableMinor)return fail()
 return {...d,identity}
}
export function mapProjectCreated(value:unknown,identity:Identity,input:ProjectInput){const d=value as {snapshot:ProjectSnapshot;replayed:boolean};const s=mapProjects(d?.snapshot,identity);const r=s.records[0];const i=validateProject(input);if(!canCreateProject(identity)||s.records.length!==1||typeof d.replayed!=='boolean'||!r||r.code!==i.code||r.name!==i.name||r.description!==i.description||r.startDate!==i.startDate||r.endDate!==i.endDate||r.state!=='PLANNED'||r.version!==1||r.history.length!==1||r.history[0]?.actorId!==identity.id||r.history[0]?.reason!==i.reason||r.summary.work.length||r.summary.allowances.length||r.summary.availableMinor!==0)return fail();return {identity,record:r,replayed:d.replayed}}
