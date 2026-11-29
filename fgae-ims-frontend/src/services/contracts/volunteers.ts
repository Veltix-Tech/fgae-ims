import type {Identity} from './auth'
import {AreaError,canReadAreas,canReadAreaBranch,type AreaBranch} from './areas'
import {canReview,canReviewBranch} from './review'
import {normalizePhone,personalErrors,type RegistrationConfig} from './registration'
export type VolunteerState='ACTIVE'|'INACTIVE'
export type MembershipState='NOT_A_MEMBER'|'APPLIED'|'ACTIVE_MEMBER'
export interface VolunteerValues {name:string;branchId:string;supervisorId:string|null;state:VolunteerState}
export interface VolunteerPrivate {email:string;phone:string;birthDate:string;gender:string}
export interface VolunteerAudit {id:string;at:string;actorId:string;actor:string;reason:string|null;action:'UPDATE'|'TRANSFER'|'DEACTIVATE'|'REACTIVATE';before:VolunteerValues;after:VolunteerValues;privateBefore:VolunteerPrivate|null;privateAfter:VolunteerPrivate|null}
export interface VolunteerRecord extends VolunteerValues {id:string;version:number;createdAt:string;updatedAt:string;membership:MembershipState;sensitive:VolunteerPrivate|null;applicationId:string|null;history:VolunteerAudit[]}
export interface VolunteerWork {id:string;title:string;state:string;at:string;branchId:string;facility:string|null;supervisor:string|null;pendingAttendance:number}
export interface VolunteerImpact {version:number;activeAssignments:number;pendingAttendance:number}
export interface VolunteerSnapshot {identity:Identity;complete:true;records:VolunteerRecord[];branches:AreaBranch[];supervisors:{id:string;name:string;branchIds:string[]}[];config:RegistrationConfig}
export interface VolunteerDetail extends VolunteerSnapshot {record:VolunteerRecord;work:VolunteerWork[];impact:VolunteerImpact}
export interface VolunteerInput extends VolunteerValues {id:string;version:number;phone:string;birthDate:string;gender:string;reason:string;idempotencyKey:string;confirmed:boolean}
export interface VolunteerService {load(signal:AbortSignal):Promise<VolunteerSnapshot>;detail(id:string,signal:AbortSignal):Promise<VolunteerDetail>;update(input:VolunteerInput,signal?:AbortSignal):Promise<{identity:Identity;record:VolunteerRecord;replayed:boolean}>}
export const canReadVolunteers=canReadAreas
export const canEditVolunteers=canReview
export const canReadVolunteerBranch=canReadAreaBranch
export const canEditVolunteerBranch=canReviewBranch
const text=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()
const date=(v:unknown)=>text(v)&&/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v))
const states=['ACTIVE','INACTIVE']
export function validateVolunteer(input:VolunteerInput,old:VolunteerRecord,config:RegistrationConfig){
 if(!old.sensitive)throw new AreaError('FORBIDDEN')
 if(input.id!==old.id||input.version!==old.version)throw new AreaError('CONFLICT')
 const value={...input,name:input.name.trim(),phone:normalizePhone(input.phone),reason:input.reason.trim()}
 if(!input.confirmed||!text(input.idempotencyKey)||input.idempotencyKey.length>100||value.reason.length<5||value.reason.length>1000||!states.includes(value.state)||value.supervisorId!==null&&!text(value.supervisorId))throw new AreaError('VALIDATION')
 const fields={fullName:value.name,email:old.sensitive.email,phone:value.phone,birthDate:value.birthDate,gender:value.gender,branchId:value.branchId}
 // An unchanged archived placement may be retained while correcting historical identity data.
 const branches=config.branches.some(b=>b.id===old.branchId)?config.branches:[...config.branches,{id:old.branchId,name:old.branchId}]
 if(Object.keys(personalErrors(fields,{...config,branches})).length)throw new AreaError('VALIDATION')
 return value
}
function privateValues(p:VolunteerPrivate|null){return !!p&&text(p.email)&&typeof p.phone==='string'&&typeof p.birthDate==='string'&&(!p.birthDate||/^\d{4}-\d{2}-\d{2}$/.test(p.birthDate)&&Number.isFinite(Date.parse(p.birthDate))&&new Date(p.birthDate).toISOString().slice(0,10)===p.birthDate)&&['','FEMALE','MALE','OTHER','UNDISCLOSED'].includes(p.gender)}
function values(v:VolunteerValues){return !!v&&text(v.name)&&text(v.branchId)&&states.includes(v.state)&&(v.supervisorId===null||text(v.supervisorId))}
export function mapVolunteer(record:unknown,identity:Identity,branches:AreaBranch[]):VolunteerRecord{
 const r=record as VolunteerRecord;const fail=()=>{throw new AreaError('INVALID_RESPONSE')}
 if(!r||!text(r.id)||!Number.isSafeInteger(r.version)||r.version<1||!date(r.createdAt)||!date(r.updatedAt)||Date.parse(r.updatedAt)<Date.parse(r.createdAt)||!values(r)||!['NOT_A_MEMBER','APPLIED','ACTIVE_MEMBER'].includes(r.membership)||!Array.isArray(r.history))return fail()
 const branch=branches.find(b=>b.id===r.branchId);if(!branch||!canReadVolunteerBranch(identity,branch))return fail()
 const sensitive=canEditVolunteerBranch(identity,branch)
 if(sensitive?!privateValues(r.sensitive):r.sensitive!==null||r.applicationId!==null)return fail()
 if(r.applicationId!==null&&!text(r.applicationId)||r.history.length!==r.version-1)return fail()
 const ids=new Set<string>();let previous=r.createdAt
 for(const h of r.history){if(!h||!text(h.id)||ids.has(h.id)||!date(h.at)||Date.parse(h.at)<Date.parse(previous)||Date.parse(h.at)>Date.parse(r.updatedAt)||!text(h.actorId)||!text(h.actor)||!['UPDATE','TRANSFER','DEACTIVATE','REACTIVATE'].includes(h.action)||!values(h.before)||!values(h.after))return fail();ids.add(h.id);previous=h.at
  if(sensitive? !text(h.reason)||!privateValues(h.privateBefore)||!privateValues(h.privateAfter):h.reason!==null||h.privateBefore!==null||h.privateAfter!==null)return fail()
  const moved=h.before.branchId!==h.after.branchId;const changedState=h.before.state!==h.after.state;const expected=moved?'TRANSFER':changedState?h.after.state==='INACTIVE'?'DEACTIVATE':'REACTIVATE':'UPDATE'
  if(h.action!==expected||changedState&&(moved||h.before.supervisorId!==h.after.supervisorId)||sensitive&&h.privateBefore?.email!==h.privateAfter?.email)return fail()
 }
 for(let index=1;index<r.history.length;index++){const before=r.history[index]!.before;const after=r.history[index-1]!.after;if((['name','branchId','supervisorId','state'] as const).some(k=>before[k]!==after[k]))return fail()}
 const last=r.history.at(-1);if(last&&(['name','branchId','supervisorId','state'] as const).some(k=>last.after[k]!==r[k]))return fail()
 if(last&&sensitive&&(['email','phone','birthDate','gender'] as const).some(k=>last.privateAfter?.[k]!==r.sensitive?.[k]))return fail()
 return r
}
export function mapVolunteers(value:unknown,identity:Identity):VolunteerSnapshot{
 const d=value as VolunteerSnapshot;const fail=()=>{throw new AreaError('INVALID_RESPONSE')}
 if(!d||d.identity?.id!==identity.id||d.complete!==true||!canReadVolunteers(identity)||!Array.isArray(d.records)||!Array.isArray(d.branches)||!Array.isArray(d.supervisors)||!d.config||!text(d.config.version)||!Array.isArray(d.config.branches)||!Array.isArray(d.config.documents)||!Array.isArray(d.config.requiredFields))return fail()
 if(d.branches.some(b=>!b||!text(b.id)||!text(b.name)||!text(b.areaId)||!['ACTIVE','ARCHIVED'].includes(b.state)||!canReadVolunteerBranch(identity,b))||new Set(d.branches.map(b=>b.id)).size!==d.branches.length||new Set(d.records.map(r=>r.id)).size!==d.records.length)return fail()
 if(d.config.requiredFields.some(f=>!['fullName','email','phone','birthDate','gender','branchId'].includes(f))||d.config.branches.some(b=>!b||!text(b.name)||!d.branches.some(x=>x.id===b.id&&x.state==='ACTIVE'))||d.supervisors.some(s=>!s||!text(s.id)||!text(s.name)||!Array.isArray(s.branchIds)||s.branchIds.some(id=>!d.branches.some(b=>b.id===id))))return fail()
 d.records.forEach(r=>mapVolunteer(r,identity,d.branches));return {...d,identity}
}
export function mapVolunteerDetail(value:unknown,identity:Identity,id:string):VolunteerDetail{
 const d=value as VolunteerDetail;const snapshot=mapVolunteers(d,identity)
 if(d.record?.id!==id||!snapshot.records.some(r=>r.id===id)||!Array.isArray(d.work)||!d.impact||d.impact.version!==d.record.version||![d.impact.activeAssignments,d.impact.pendingAttendance].every(n=>Number.isSafeInteger(n)&&n>=0))throw new AreaError('INVALID_RESPONSE')
 mapVolunteer(d.record,identity,d.branches)
 if(new Set(d.work.map(w=>w?.id)).size!==d.work.length||d.impact.activeAssignments<d.work.filter(w=>w&&!['COMPLETED','CANCELLED'].includes(w.state)).length||d.impact.pendingAttendance<d.work.reduce((n,w)=>n+(w?.pendingAttendance??0),0))throw new AreaError('INVALID_RESPONSE')
 if(snapshot.records.find(r=>r.id===id)?.version!==d.record.version||d.work.some(w=>!w||!text(w.id)||!text(w.title)||!['PLANNED','ACTIVE','COMPLETED','CANCELLED'].includes(w.state)||!date(w.at)||!d.branches.some(b=>b.id===w.branchId)||w.facility!==null&&!text(w.facility)||w.supervisor!==null&&!text(w.supervisor)||!Number.isSafeInteger(w.pendingAttendance)||w.pendingAttendance<0))throw new AreaError('INVALID_RESPONSE')
 return {...d,identity}
}
