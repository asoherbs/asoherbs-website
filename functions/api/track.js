// Public order tracking. A high-entropy bearer token is required; order number alone is never accepted.
const headers={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
export async function onRequestGet({request,env}){
 if(!env.ORDERS_DB)return json({error:"Tracking is temporarily unavailable."},503);
 const token=new URL(request.url).searchParams.get("token")||"";
 if(!/^[a-f0-9]{64}$/.test(token))return json({error:"A valid private tracking link is required."},400);
 try{
  const row=await env.ORDERS_DB.prepare(`SELECT o.order_number,o.product_name,o.quantity,o.payment_status,o.fulfillment_status,o.created_at,o.updated_at,o.delivery_city,o.delivery_state,d.delivery_method,d.delivery_company,d.tracking_number AS dispatch_tracking,d.transport_park,d.driver_name,d.driver_phone,d.delivery_time FROM order_tracking_tokens t JOIN orders o ON o.order_number=t.order_number LEFT JOIN order_delivery_details d ON d.order_number=o.order_number WHERE t.token_hash=? AND t.revoked_at IS NULL LIMIT 1`).bind(await hash(token)).first();
  if(!row)return json({error:"This tracking link is invalid or has expired. Contact info@asoherbs.com for assistance."},404);
  return json({success:true,order:{order_number:row.order_number,product:row.product_name,quantity:row.quantity,payment_status:row.payment_status,status:row.fulfillment_status,created_at:row.created_at,updated_at:row.updated_at,city:row.delivery_city,state:row.delivery_state,delivery_method:row.delivery_method,delivery_company:row.delivery_company,tracking_number:row.dispatch_tracking,transport_park:row.transport_park,driver_name:row.driver_name,driver_phone:row.driver_phone,estimated_delivery:row.delivery_time}});
 }catch(e){console.error('Tracking lookup failed',e?.message);return json({error:"Unable to retrieve tracking details."},500)}
}
async function hash(value){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
