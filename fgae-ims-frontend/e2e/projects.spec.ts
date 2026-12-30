import {test,expect,type Page} from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import {projectCopy} from '../src/features/projects/copy'
import {en} from '../src/i18n/locales/en/auth'
import {am} from '../src/i18n/locales/am/auth'
async function login(page:Page,email='super.admin@example.test',locale:'en'|'am'='en'){const t=locale==='en'?en:am;await page.goto('/sign-in');await page.locator('#email').fill(email);await page.locator('#password').fill('Demo-only-2026!');await page.getByRole('button',{name:t.signIn,exact:true}).click();await expect(page.getByRole('heading',{name:t.signedIn})).toBeVisible()}
async function choose(page:Page,id:string,value:string){await page.locator(`#${id}`).click();await page.locator(`#${id}-options [data-option-value="${value}"]`).click()}
async function responsive(page:Page,name:string){for(const width of [360,390,768,1024,1440]){await page.setViewportSize({width,height:900});await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(document.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})))});expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:`docs/screenshots/${name}-${width}.png`,fullPage:true,animations:'disabled'})}}

for(const locale of ['en','am'] as const)test(`project directory, creation and details ${locale}`,async({page})=>{test.setTimeout(240000);const c=projectCopy[locale];const t=locale==='en'?en:am;await page.addInitScript(l=>localStorage.setItem('fgae.locale',l),locale);await login(page,'super.admin@example.test',locale);await page.goto('/projects');await expect(page.locator('.project-list > li')).toHaveCount(2);await responsive(page,`projects-${locale}`);await page.locator('#project-search').fill('Missing');await expect(page.getByText(c.empty,{exact:true})).toBeVisible();await page.getByRole('button',{name:t.portClear,exact:true}).click();await page.getByRole('button',{name:c.filters,exact:true}).click();await choose(page,'project-status','PLANNED');await expect(page.getByText(c.empty,{exact:true})).toBeVisible();await choose(page,'project-status','');await page.getByRole('link',{name:'Demo community outreach project',exact:true}).click();await expect(page.getByRole('heading',{name:'Demo community outreach project',exact:true})).toBeVisible();await responsive(page,`project-detail-${locale}`);await page.getByRole('button',{name:c.evidence,exact:true}).click();await expect(page.getByText(c.availableEvidence,{exact:true})).toHaveCount(2);await page.getByRole('button',{name:c.budget,exact:true}).click();await expect(page.getByRole('heading',{name:'Demo outreach allocation',exact:true})).toBeVisible();if(locale==='en'){await page.getByRole('button',{name:c.allowances,exact:true}).click();const allowancePanel=page.locator('#project-allowances-panel .accordion-content');const box=await allowancePanel.boundingBox();expect(box!.height).toBeLessThanOrEqual(370);expect(await allowancePanel.evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([])}await page.getByRole('link',{name:c.back,exact:true}).click();await page.locator('.directory-toolbar').getByRole('link',{name:c.create,exact:true}).click();await responsive(page,`project-create-${locale}`);await page.getByRole('button',{name:c.review,exact:true}).click();await expect(page.getByRole('alert')).toContainText(c.invalid);await page.locator('#project-name').fill('Reviewed project');await page.locator('#project-code').fill('REVIEW-01');await page.locator('#project-description').fill('Community programme objectives');await page.locator('#project-startDate').fill('2027-01-01');await page.locator('#project-endDate').fill('2027-12-31');await page.locator('#project-reason').fill('Approved annual programme');await page.getByRole('button',{name:c.review,exact:true}).click();await expect(page.getByRole('button',{name:c.save,exact:true})).toBeDisabled();await page.locator('#project-confirm').check();await page.getByRole('button',{name:c.save,exact:true}).click();await expect(page.getByRole('heading',{name:c.saved,exact:true})).toBeVisible();await page.getByRole('link',{name:c.view,exact:true}).click();await expect(page.getByRole('heading',{name:'Reviewed project',exact:true})).toBeVisible();await page.reload();await expect(page.getByRole('heading',{name:'Reviewed project',exact:true})).toBeVisible();if(locale==='am')expect(await page.locator('main').innerText()).not.toContain('።')})
test('project manager scope survives focus, denies creation and clears expired content',async({page})=>{test.setTimeout(90000);await login(page,'project.manager@example.test');await page.goto('/projects');await expect(page.locator('.project-list > li')).toHaveCount(1);await expect(page.locator('.directory-toolbar a')).toHaveCount(0);await page.getByRole('link',{name:'Demo community outreach project',exact:true}).click();await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.getByRole('heading',{name:'Demo community outreach project',exact:true})).toBeVisible();await page.getByRole('button',{name:projectCopy.en.people,exact:true}).click();await expect(page.getByRole('heading',{name:'Demo 8',exact:true})).toBeVisible();expect(await page.locator('main').innerText()).not.toContain('@example.test');await page.goto('/projects/fictional-project-b');await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote);await page.goto('/projects/new');await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote);await page.goto('/projects/fictional-project-a');await expect(page.getByRole('heading',{name:'Demo community outreach project',exact:true})).toBeVisible();await page.evaluate(()=>{sessionStorage.clear();window.dispatchEvent(new Event('focus'))});await expect(page.getByRole('heading',{name:'Demo community outreach project',exact:true})).toHaveCount(0);await page.getByRole('button',{name:en.resetSignIn,exact:true}).click();await expect(page).toHaveURL(/returnTo=%2Fprojects%2Ffictional-project-a/)})
test('project pagination fits content and creation guards unsaved changes',async({page})=>{await login(page);await page.evaluate(()=>{const projects=Array.from({length:8},(_,i)=>({id:`extra-${i}`,code:`EXTRA-${i}`,name:`Extra project ${i}`,description:'Testing pagination',startDate:'2027-01-01',endDate:'2027-12-31',state:'PLANNED',version:1,createdAt:'2026-11-29T09:00:00Z',history:[]}));localStorage.setItem('fgae.synthetic.areas.v1',JSON.stringify({areas:[],receipts:{},projects}))});await page.goto('/projects');await expect(page.locator('.project-list>li')).toHaveCount(8);const before=await page.locator('.area-directory').boundingBox();await page.getByRole('button',{name:en.portNext,exact:true}).click();await expect(page.locator('.project-list>li')).toHaveCount(2);await expect(page.locator('.area-result-heading h3')).toBeFocused();expect((await page.locator('.area-directory').boundingBox())!.height).toBeLessThan(before!.height);await page.reload();await expect(page.locator('.project-list>li')).toHaveCount(2);await page.goto('/projects/new');await page.locator('#project-name').fill('Unsaved');page.once('dialog',d=>d.dismiss());await page.getByRole('link',{name:projectCopy.en.back,exact:true}).click();await expect(page.locator('#project-name')).toHaveValue('Unsaved')})

test('live project create retries the same key and rejects incomplete or inconsistent server data',async({page})=>{test.setTimeout(90000);const c=projectCopy.en;const actor={id:'live-admin',display_name:'Live administrator',email:'admin@org.test',account_status:'ACTIVE',must_change_password:false,role_grants:[{role:'SUPER_ADMIN',scope:{kind:'global',id:'*'}}]};let complete=false;let attempts=0;const keys:string[]=[];let stored:Record<string,unknown>|null=null;const snapshot=()=>({ownerId:actor.id,complete,generatedAt:'2026-11-29T10:00:00Z',records:stored?[stored]:[]});await page.route('**/auth/refresh',r=>r.fulfill({json:{success:true,data:{access_token:'token'}}}));await page.route('**/auth/me',r=>r.fulfill({json:{success:true,data:actor}}));await page.route('**/projects',r=>{if(r.request().isNavigationRequest())return r.continue();if(r.request().method()==='GET')return r.fulfill({json:{success:true,data:snapshot()}});const i=r.request().postDataJSON();keys.push(r.request().headers()['idempotency-key']!);attempts++;if(attempts===1)return r.fulfill({status:503,json:{code:'UNAVAILABLE'}});stored={id:'live-project',name:i.name,code:i.code,description:i.description,startDate:i.startDate,endDate:i.endDate,state:'PLANNED',version:1,createdAt:'2026-11-29T10:00:00Z',history:[{id:'audit-1',actorId:actor.id,actor:actor.display_name,at:'2026-11-29T10:00:00Z',reason:i.reason}],summary:{id:'live-project',name:i.name,state:'PLANNED',startAt:`${i.startDate}T00:00:00+03:00`,endAt:`${i.endDate}T23:59:59+03:00`,availableMinor:0,work:[],allowances:[]}};return r.fulfill({json:{success:true,data:{snapshot:snapshot(),replayed:false}}})});let badBudget=true;await page.route('**/projects/live-project',r=>r.request().isNavigationRequest()?r.continue():r.fulfill({json:{success:true,data:{...snapshot(),record:stored,people:[],evidence:[],budgets:badBudget?[{id:'budget-1',title:'Incorrect budget',availableMinor:10000}]:[]}}}));await page.goto('http://127.0.0.1:5174/projects/new');await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable);complete=true;await page.getByRole('button',{name:en.appRetry,exact:true}).click();await page.locator('#project-name').fill('Live programme');await page.locator('#project-code').fill('LIVE-01');await page.locator('#project-description').fill('Community programme objectives');await page.locator('#project-startDate').fill('2027-01-01');await page.locator('#project-endDate').fill('2027-12-31');await page.locator('#project-reason').fill('Approved programme creation');await page.getByRole('button',{name:c.review,exact:true}).click();await page.locator('#project-confirm').check();await page.getByRole('button',{name:c.save,exact:true}).click();await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable);await page.getByRole('button',{name:c.save,exact:true}).click();await expect(page.getByRole('heading',{name:c.saved,exact:true})).toBeVisible();expect(keys[0]).toBeTruthy();expect(keys[1]).toBe(keys[0]);await page.getByRole('link',{name:c.view,exact:true}).click();await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable);badBudget=false;await page.getByRole('button',{name:en.appRetry,exact:true}).click();await expect(page.getByRole('heading',{name:'Live programme',exact:true})).toBeVisible();expect(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('fgae.synthetic')))).toBe(false)})

for(const locale of ['en','am'] as const)test(`project edit enforces dependency guards, records audit diff and stays accessible ${locale}`,async({page})=>{
  test.setTimeout(240000)
  const c=projectCopy[locale]
  await page.addInitScript(l=>localStorage.setItem('fgae.locale',l),locale)
  await login(page,'super.admin@example.test',locale)
  await page.goto('/projects/fictional-project-a')
  await page.getByRole('link',{name:c.editProject,exact:true}).click()
  await expect(page.getByRole('heading',{name:c.editProject,exact:true})).toBeVisible()
  await responsive(page,`project-edit-${locale}`)
  const startBox=await page.locator('#project-startDate').boundingBox()
  const endBox=await page.locator('#project-endDate').boundingBox()
  expect(Math.abs(startBox!.y-endBox!.y)).toBeLessThan(8)
  expect(startBox!.x).toBeLessThan(endBox!.x)

  await page.locator('#project-startDate').fill('2026-11-05')
  await expect(page.getByText(c.datesBlocked,{exact:true})).toBeVisible()
  await expect(page.getByRole('button',{name:c.reviewChanges,exact:true})).toBeDisabled()
  await page.locator('#project-startDate').fill('2026-11-01')

  await choose(page,'project-state','COMPLETED')
  await expect(page.getByText(c.completeBlocked,{exact:true})).toBeVisible()
  await expect(page.getByRole('button',{name:c.reviewChanges,exact:true})).toBeDisabled()
  await choose(page,'project-state','ACTIVE')

  await page.locator('#project-endDate').fill('2027-02-15')
  await page.locator('#project-description').fill('Expanded community outreach, youth education and volunteer onboarding')
  await page.locator('#project-reason').fill('Extended project delivery timeline for Q1')
  await page.getByRole('button',{name:c.reviewChanges,exact:true}).click()
  await expect(page.getByRole('heading',{name:c.reviewChanges,exact:true})).toBeVisible()
  await page.getByRole('button',{name:c.before,exact:true}).click()
  await expect(page.getByText(locale === 'am' ? '2019' : '2026', { exact: false }).first()).toBeVisible()
  await page.locator('#project-confirm').check()
  await page.getByRole('button',{name:c.saveChanges,exact:true}).click()
  await expect(page.getByRole('heading',{name:c.updated,exact:true})).toBeVisible()
  await page.getByRole('link',{name:c.view,exact:true}).click()
  await page.getByRole('button',{name:c.history,exact:true}).click()
  await expect(page.getByRole('heading',{name:c.auditUpdate,exact:true})).toBeVisible()
  await page.getByRole('button',{name:c.changes,exact:true}).click()
  await expect(page.getByRole('heading',{name:c.before,exact:true})).toBeVisible()
  if(locale==='am')expect(await page.locator('main').innerText()).not.toContain('።')
})

test('project manager edits assigned project with read-only code and keeps returnTo across expiry',async({page})=>{
  test.setTimeout(90000)
  const c=projectCopy.en
  await login(page,'project.manager@example.test')
  await page.goto('/projects/fictional-project-a/edit')
  await expect(page.locator('#project-code')).toHaveAttribute('readonly','')
  await page.locator('#project-endDate').fill('2027-01-15')
  await page.locator('#project-reason').fill('Manager approved extension')
  await page.getByRole('button',{name:c.reviewChanges,exact:true}).click()
  await page.locator('#project-confirm').check()
  await page.getByRole('button',{name:c.saveChanges,exact:true}).click()
  await expect(page.getByRole('heading',{name:c.updated,exact:true})).toBeVisible()
  await page.goto('/projects/fictional-project-b/edit')
  await expect(page.getByRole('alert')).toContainText(en.mgrDeniedNote)
  await page.goto('/projects/fictional-project-a/edit')
  await expect(page.locator('#project-name')).toBeVisible()
  await page.evaluate(()=>{sessionStorage.clear();window.dispatchEvent(new Event('focus'))})
  await expect(page.locator('#project-name')).toHaveCount(0)
  await page.getByRole('button',{name:en.resetSignIn,exact:true}).click()
  await expect(page).toHaveURL(/returnTo=%2Fprojects%2Ffictional-project-a%2Fedit/)
})

test('live project update loads impact, retries PUT with same idempotency key and avoids mocks',async({page})=>{
  test.setTimeout(90000)
  const c=projectCopy.en
  const actor={id:'live-admin',display_name:'Live administrator',email:'admin@org.test',account_status:'ACTIVE',must_change_password:false,role_grants:[{role:'SUPER_ADMIN',scope:{kind:'global',id:'*'}}]}
  const baseValues={code:'LIVE-01',name:'Live programme',description:'Initial community objectives',startDate:'2027-01-01',endDate:'2027-12-31',state:'PLANNED'}
  let stored={id:'live-project',...baseValues,version:1,createdAt:'2026-11-29T10:00:00Z',history:[{id:'audit-1',actorId:actor.id,actor:actor.display_name,at:'2026-11-29T10:00:00Z',reason:'Initial setup',action:'CREATE'}],summary:{id:'live-project',name:baseValues.name,state:'PLANNED',startAt:'2027-01-01T00:00:00+03:00',endAt:'2027-12-31T23:59:59+03:00',availableMinor:0,work:[],allowances:[]}}
  const impact={ownerId:actor.id,projectId:'live-project',version:1,activities:0,activeActivities:0,openAllocations:0,unsettledAllowances:0,pendingPayments:0,availableMinor:0,assignedAccounts:1,minActivityStart:null,maxActivityEnd:null}
  let attempts=0
  const keys:string[]=[]
  await page.route('**/auth/refresh',r=>r.fulfill({json:{success:true,data:{access_token:'token'}}}))
  await page.route('**/auth/me',r=>r.fulfill({json:{success:true,data:actor}}))
  await page.route('**/projects/live-project/impact',r=>r.fulfill({json:{success:true,data:impact}}))
  await page.route('**/projects/live-project',r=>{
    if(r.request().isNavigationRequest())return r.continue()
    if(r.request().method()==='GET')return r.fulfill({json:{success:true,data:{ownerId:actor.id,complete:true,generatedAt:'2026-11-29T10:00:00Z',records:[stored],record:stored,people:[],evidence:[],budgets:[]}}})
    const body=r.request().postDataJSON()
    keys.push(r.request().headers()['idempotency-key']!)
    attempts++
    if(attempts===1)return r.fulfill({status:503,json:{code:'UNAVAILABLE'}})
    const nextValues={code:body.code,name:body.name,description:body.description,startDate:body.startDate,endDate:body.endDate,state:body.state}
    stored={...stored,...nextValues,version:2,history:[...stored.history,{id:'audit-2',actorId:actor.id,actor:actor.display_name,at:'2026-11-30T10:00:00Z',reason:body.reason,action:'UPDATE'}],summary:{...stored.summary,name:body.name,state:body.state,startAt:`${body.startDate}T00:00:00+03:00`,endAt:`${body.endDate}T23:59:59+03:00`}}
    const lastHistory=stored.history.at(-1) as Record<string,unknown>
    lastHistory.before=baseValues
    lastHistory.after=nextValues
    return r.fulfill({json:{success:true,data:{snapshot:{ownerId:actor.id,complete:true,generatedAt:'2026-11-30T10:00:00Z',records:[stored]},replayed:false}}})
  })
  await page.goto('http://127.0.0.1:5174/projects/live-project/edit')
  await expect(page.getByRole('heading',{name:c.editProject,exact:true})).toBeVisible()
  await page.locator('#project-name').fill('Updated live programme')
  await page.locator('#project-reason').fill('Approved live update')
  await page.getByRole('button',{name:c.reviewChanges,exact:true}).click()
  await page.locator('#project-confirm').check()
  await page.getByRole('button',{name:c.saveChanges,exact:true}).click()
  await expect(page.getByRole('alert')).toContainText(en.mgrUnavailable)
  await page.getByRole('button',{name:c.saveChanges,exact:true}).click()
  await expect(page.getByRole('heading',{name:c.updated,exact:true})).toBeVisible()
  expect(keys[0]).toBeTruthy()
  expect(keys[1]).toBe(keys[0])
  expect(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('fgae.synthetic')))).toBe(false)
})
