// All MQTT traffic, off the main thread. {listen} receives for the host; {send} delivers one guest message.
importScripts('mqtt.min.js');
const seen=new Set();
onmessage=e=>{const {relays,topic,send}=e.data,up=new Set();
 relays.forEach(u=>{const m=mqtt.connect(u,{protocolVersion:5,reconnectPeriod:10000,connectTimeout:8000});m.on('error',()=>{});
  if(send){m.publish(topic,send,{qos:1,retain:true,properties:{messageExpiryInterval:43200}},x=>{if(!x)postMessage({sent:true});m.end()});return}
  m.on('connect',()=>{up.add(u);postMessage({up:up.size});m.subscribe(topic+'+',{qos:1})});
  m.on('close',()=>{if(up.delete(u))postMessage({up:up.size})});
  m.on('message',(t,p)=>{const x=p.toString();if(!x||x.length>4000||seen.has(x)||seen.size>400)return;seen.add(x);postMessage({text:x})})})};
