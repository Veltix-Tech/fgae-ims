import {useLocale} from '../../i18n/locale'
import type {VolunteerSnapshot,VolunteerValues,VolunteerPrivate} from '../../services/contracts/volunteers'
import {volunteerCopy} from './copy'
export function VolunteerFacts({value,privateValue,data}:{value:VolunteerValues;privateValue?:VolunteerPrivate|null;data:VolunteerSnapshot}){
 const {locale}=useLocale();const c=volunteerCopy[locale]
 const facts:[string,string][]=[[c.name,value.name],[c.branch,data.branches.find(b=>b.id===value.branchId)?.name??c.notRecorded],[c.supervisor,value.supervisorId?data.supervisors.find(s=>s.id===value.supervisorId)?.name??c.notRecorded:c.none],[c.status,c[value.state]]]
 if(privateValue)facts.push([c.email,privateValue.email],[c.phone,privateValue.phone||c.notRecorded],[c.birthDate,privateValue.birthDate||c.notRecorded],[c.gender,c[privateValue.gender as 'FEMALE']??c.notRecorded])
 return <dl className="review-facts">{facts.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
}
