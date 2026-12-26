// Runs the host's MQTT connections off the main thread, receive-only.
importScripts('mqtt.min.js');
onmessage=e=>{const {relays,topic}=e.data;let up=new Set();
 relays.forEach(u=>{const m=mqtt.connect(u,{protocolVersion:5,reconnectPeriod:4000,connectTimeout:8000});
  m.on('connect',()=>{up.add(u);postMessage({up:up.size});m.subscribe(topic+'+',{qos:1})});
  m.on('close',()=>{up.delete(u);postMessage({up:up.size})});m.on('error',()=>{});
  m.on('message',(t,p)=>{if(p.length)postMessage({text:p.toString()})})})};
