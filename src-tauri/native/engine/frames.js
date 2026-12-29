import {ABLAUF_SCENES} from "../../../frontend/src/showbox/showbox-ablaeufe.mjs"
import {DRAHT_SCENES} from "../../../frontend/src/showbox/showbox-drahtgitter.mjs"
import {GEFECHT_SCENES} from "../../../frontend/src/showbox/showbox-gefechte.mjs"
const scenes={...ABLAUF_SCENES,...DRAHT_SCENES,...GEFECHT_SCENES}
export function frame(style,time) {
  const commands=[]
  const brush={measureText:s=>({width:String(s).length*9})}
  for(const name of ["beginPath","closePath","moveTo","lineTo","arc","ellipse","fillRect","strokeRect","fill",
    "stroke","clip","translate","rotate","scale","bezierCurveTo","save","restore","transform","fillText","strokeText","setLineDash"])
    brush[name]=(...args)=>{commands.push([name,...args])}
  for (const name of ["createLinearGradient","createRadialGradient","createConicGradient"]) brush[name]=(...points)=>{
    const stops=[];return {points,stops,addColorStop(position,color){stops.push([position,color])}}
  }
  const ctx=new Proxy(brush,{set(target,key,value){target[key]=value;commands.push([key,value]);return true}})
  scenes[style].draw(ctx,time)
  return commands
}
