import {HeldDrive,exitBearing} from './held-drive.js';
import {pointAt,angleDelta} from './road-engine.js';

export const DEFAULT_GEARS=[0,.35,.65,1,1.8,3];
export function gearMultipliers(values){return Array.isArray(values)&&values.length===6&&values[0]===0&&values.slice(1).every((v,i)=>Number.isFinite(v)&&v>0&&v<=5&&v>values[i])?[...values]:[...DEFAULT_GEARS];}

export class RoadTripDrive extends HeldDrive {
  constructor(graph,mission,notify,settings){super(graph,mission,notify,settings);this.multipliers=gearMultipliers(mission.transmission?.multipliers);this.defaultGear=Number.isInteger(mission.transmission?.defaultGear)?Math.max(1,Math.min(5,mission.transmission.defaultGear)):2;this.setGear(this.defaultGear);}
  reset(){super.reset();this.gear=this.defaultGear??2;this.maxGearUsed=this.gear;this.releaseDecel=0;}
  setGear(value){if(!Number.isInteger(value)||value<0||value>5)return false;this.gear=value;this.maxGearUsed=Math.max(this.maxGearUsed||0,value);if(!value)this.stop();return true;}
  setSteer(heading,power=1){
    if(!Number.isFinite(heading)||!power)this.releaseDecel=Math.max(100,this.speed/.25);
    else this.releaseDecel=0;
    super.setSteer(this.gear===0?null:heading,power);
  }
  brakeRate(){return Math.max(super.brakeRate(),this.releaseDecel||0);}
  gearMultiplier(){return (this.multipliers||DEFAULT_GEARS)[this.gear??2];}
  cruiseSpeed(){
    const motorway=this.edge&&['motorway','trunk','motorway_link','trunk_link'].includes(this.edge.kind);
    const highway=Number(this.mission.transmission?.highwayMultiplier??1);
    const boost=motorway&&this.gear>=4?Math.max(1,Math.min(20,Number.isFinite(highway)?highway:1)):1;
    const free=super.cruiseSpeed()*this.gearMultiplier()*boost;
    if(!this.edge)return free;
    const next=this.intendedExit(this.edge.to,this.edge),remaining=this.edge.length-this.along;
    const turn=next?Math.abs(angleDelta(exitBearing(next),pointAt(this.edge,this.edge.length).heading)):Math.PI;
    // Slow before sharp turns / unclear exits, without dropping graph segments.
    const cap=!next?0:turn>Math.PI/6?20:free;
    return Math.min(free,Math.sqrt(cap*cap+2*85*remaining));
  }
  save(){return {...super.save(),transmission:{gear:this.gear,maxGearUsed:this.maxGearUsed}};}
  restore(saved){if(!super.restore(saved))return false;this.setGear(Number.isInteger(saved.transmission?.gear)?saved.transmission.gear:this.defaultGear);this.maxGearUsed=Math.max(this.gear,Math.min(5,saved.transmission?.maxGearUsed||this.gear));return true;}
}
