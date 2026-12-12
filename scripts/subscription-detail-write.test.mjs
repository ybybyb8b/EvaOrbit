import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import ts from "typescript";
import {responseError} from "../src/lib/response-error.ts";
import {isManualSubscription,membershipState,subscriptionDate} from "../src/lib/subscriptions.ts";

const source=readFileSync(new URL("../src/app/subscriptions/[id]/subscription-detail-view.tsx",import.meta.url),"utf8");
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const today="2026-12-12";
const nodes=node=>Array.isArray(node)?node.flatMap(nodes):node?.props?[node,...nodes(node.props.children)]:[];
const settle=()=>new Promise(resolve=>setImmediate(resolve));

function fixture(action,{post,get,local=false,online=true,preview=false}){
  const state=[],requests=[],exports={};
  const initial={id:7,name:"Example",status:action==="status"?"paused":"active",currentAmountMinor:100,currency:"CNY",billingIntervalValue:1,
    billingIntervalUnit:"month",startedOn:"2026-10-01",nextRenewalOn:"2026-11-30",spendByCurrency:{},payments:[],priceChanges:[]};
  let index=0;
  const useState=value=>{
    const key=index++;
    if(!(key in state))state[key]=typeof value==="function"?value():value;
    return [state[key],next=>{state[key]=typeof next==="function"?next(state[key]):next;}];
  };
  const jsx=(type,props)=>({type,props});
  const useBusinessRequest=()=>async(path,init)=>{
    requests.push({path,method:init.method??"GET",body:init.body&&JSON.parse(init.body)});
    return init.method==="POST"?post():get();
  };
  const imports={
    react:{useState,useRef:value=>useState(()=>({current:value}))[0]},
    "react/jsx-runtime":{jsx,jsxs:jsx},
    "@/components/business-request-context":{useBusinessRequest},
    "@/components/form-preview":{useFormPreview:()=>preview},
    "@/components/locale-controller":{useLocale:()=>({english:true})},
    "@/components/subscriptions-data-context":{useSubscriptionsData:()=>({local,read:async()=>Response.json(initial)})},
    "@/components/use-data-refresh":{useServerDataState:useState,useDataRefresh(){}},
    "@/lib/time":{dateInEvaOrbit:()=>today},
    "@/lib/subscriptions":{isManualSubscription,membershipState,subscriptionDate},
    "@/lib/response-error":{responseError},
  };
  new Function("require","exports","navigator",code)(name=>imports[name]??new Proxy({},{get:(_,key)=>key}),exports,{onLine:online});
  function render(){
    index=0;
    return nodes(exports.SubscriptionDetailView({initial}));
  }
  render().find(node=>node.props.children===(action==="status"?"Resume":"Record payment")&&node.props.onClick).props.onClick();
  const form=()=>render().find(node=>node.type==="FormSheet");
  const submit=()=>form().props.children.props.onSubmit({preventDefault(){}});
  const error=()=>render().find(node=>node.type==="ErrorNotice")?.props.children;
  return {render,form,submit,error,requests};
}

for(const action of ["payments","status"]){
  test(`${action} restores a closable form and explains that a rejected request is unconfirmed`,async()=>{
    const view=fixture(action,{post:()=>{throw new TypeError("Network disconnected");}});
    view.submit();await settle();
    assert.equal(view.form().props.busy,false);
    assert.equal(view.requests.length,1);
    assert.match(view.error(),action==="payments"?/confirm the payment.*payment history/:/confirm the change.*subscription status/);
    view.form().props.onClose();
    assert.equal(view.form(),undefined);
    assert.ok(view.error());
  });

  test(`${action} preserves the form and API error on HTTP rejection`,async()=>{
    const view=fixture(action,{post:()=>Response.json({error:"Conflicting change"},{status:409})});
    view.submit();await settle();
    assert.equal(view.form().props.busy,false);
    assert.match(view.error(),/Conflicting change.*HTTP 409/);
    assert.deepEqual(view.requests,[{
      path:`/api/subscriptions/7/${action}`,method:"POST",
      body:action==="payments"
        ?{scheduledFor:"2026-11-30",paidOn:today,amount:"1.00",currency:"CNY",note:"",updateCurrentPrice:false}
        :{status:"active",nextRenewalOn:today},
    }]);
  });

  test(`${action} closes on acknowledgement and reports failed refresh without resubmitting`,async()=>{
    let finishRefresh;
    const view=fixture(action,{post:()=>new Response(null,{status:201}),get:()=>new Promise(resolve=>{finishRefresh=resolve;})});
    const submit=view.form().props.children.props.onSubmit;
    submit({preventDefault(){}});
    submit({preventDefault(){}});
    await settle();
    assert.equal(view.form(),undefined);
    submit({preventDefault(){}});
    assert.deepEqual(view.requests.map(request=>request.method),["POST","GET"]);
    finishRefresh(Response.json({error:"Unavailable"},{status:503}));
    await settle();
    assert.match(view.error(),/Saved.*couldn’t refresh/);
    assert.equal(view.form(),undefined);
    assert.equal(view.render().find(node=>node.props.children==="End subscription").props.disabled,false);
    assert.deepEqual(view.requests.map(request=>request.method),["POST","GET"]);
  });

  test(`${action} reports acknowledgement even when the fresh read throws`,async()=>{
    const view=fixture(action,{post:()=>new Response(null,{status:201}),get:()=>{throw new TypeError("Network disconnected");},local:true});
    view.submit();await settle();
    assert.equal(view.form(),undefined);
    assert.match(view.error(),/Saved.*couldn’t refresh/);
    assert.deepEqual(view.requests.map(request=>request.method),["POST","GET"]);
  });
}
