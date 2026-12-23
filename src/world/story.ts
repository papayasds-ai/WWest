import * as THREE from 'three';
import { OASIS, WILLOW_CAMP } from './landscape';
import { heightAt } from './terrain';
import { regionalSite, REGION_SITES } from './regions';

type Site = 'r0' | 'r1' | 'r2' | 'r3' | 'r4' | 'b0' | 'b1' | 'b2' | 'b3' | 'd0' | 'd1' | 'd2' | 'd3' | 's0' | 's1' | 's2' | 's3' | 'f0' | 'f1' | 'f2' | 'f3';
type Mission = [string, Site, Site, string, string];
const core: Record<string, [number, number, string]> = {
  r0: [-6, 43, 'Redstone trail camp'], r1: [21, -24.5, 'Cinderwash Sheriff’s Office'],
  r2: [-18, -18.5, 'Cinderwash Hotel'], r3: [OASIS.x, OASIS.z - 10, OASIS.name], r4: [WILLOW_CAMP.x, WILLOW_CAMP.z, WILLOW_CAMP.name],
};
const chapters = ['A Stranger Returns', 'The Price of Freedom', 'The Devil’s Deal', 'Out of the Ashes', 'War Across the Frontier', 'The End of the West'];
const missions: Mission[] = [
  ['The Long Ride Home', 'r0', 'r2', 'Elias Mercer returns after seven years. A hotel register may hold a familiar name.', 'The register confirms Samuel Crowe is in Redstone Valley. The frontier has changed.'],
  ['A Town Without Mercy', 'r1', 'r3', 'A rancher has been driven from his land. Follow his trail to the oasis refuge.', 'The rancher finds shelter at Mirage Oasis and names Whitmore’s agents.'],
  ['Old Ghosts', 'r3', 'r4', 'Samuel has sent word through the caravan house. Return to the old camp.', 'Samuel welcomes Elias back. Clara Hayes and Jonah Blackwood are waiting.'],
  ['The First Blood', 'r4', 'r0', 'The hideout is exposed. Check the trail and help the camp prepare its escape routes.', 'The gang reaches safety and moves its supplies before the hunters arrive.'],
  ['Whiskey and Gunpowder', 'r1', 'r2', 'The sheriff’s accounts do not match his public story. Ask around the hotel.', 'A hotel guest links the sheriff to Whitmore’s land purchases.'],
  ['The Train Job', 'r2', 'b3', 'Samuel proposes taking a transport’s land documents and money. Meet him at Blackwood Crossing.', 'The recovered papers reveal a campaign of forced farm sales across the valley.'],
  ['Blood Brothers', 'b0', 'b1', 'Jonah’s brother is missing from the mining camp. Trace the last work ledger.', 'The missing worker is found and reunited with Jonah.'],
  ['The Broken Ranch', 'b1', 'r0', 'A ranch family needs help leaving their threatened property. Coordinate at the valley trail camp.', 'The family reaches a safe camp with their belongings.'],
  ['A Debt to Pay', 'r2', 's0', 'A gambler at the hotel knows the names of Whitmore’s backers. Seek him in Saint Denis.', 'The gambler shares a list of company patrons.'],
  ['The Iron Horse', 's3', 'd3', 'A freight manifest points toward Red Dune Station. Compare the two station records.', 'The manifests identify a hidden company shipment.'],
  ['No Witnesses', 'r1', 'd0', 'The sheriff has arranged a trap. Find Clara’s message at Red Dune Camp.', 'Clara guides Elias through the desert to safety.'],
  ['The Burning Valley', 'r0', 'r3', 'Help residents reach the oasis refuge as Redstone comes under attack.', 'The survivors report that Samuel has been negotiating with Whitmore.'],
  ['The Millionaire’s Party', 's0', 's1', 'A private gathering offers access to the company’s guests. Follow the guest list.', 'The guest list ties several officials to Whitmore.'],
  ['A Dangerous Woman', 's1', 's0', 'Clara’s meeting has gone wrong. Find her at the grand hotel.', 'Clara escapes and brings a note from the company office.'],
  ['The Missing Ledger', 's1', 'd1', 'The company ledger was moved to the old survey office. Recover its records.', 'The ledger records payments for displaced properties.'],
  ['The Informant', 'd1', 'b0', 'A message in the ledger points to Jonah’s lodge. Identify the informant.', 'A frightened courier admits someone in the gang is reporting to Whitmore.'],
  ['A Town Divided', 's2', 'r1', 'The territory hall demands a response. Decide whom to support in Cinderwash.', 'Your choice changes the gang’s relationship with the town.'],
  ['The Devil’s Deal', 'r4', 's1', 'Samuel asks Elias to trust him one last time. Follow the meeting to the company office.', 'Samuel betrays Elias. The gang scatters and Elias is taken prisoner.'],
  ['The Prisoner', 'f3', 'f0', 'Elias wakes in northern custody. Find a way to the isolated homestead.', 'Elias escapes into the northern wilderness.'],
  ['Cold Blood', 'f0', 'f2', 'With supplies running low, find shelter at the frozen lake camp.', 'A sheltered fire and provisions keep Elias alive through the night.'],
  ['The Old Hunter', 'f2', 'b0', 'A trail leads back to Jonah’s timber lodge. Ask him to help rebuild the group.', 'Jonah agrees to help and shares a route through the mountains.'],
  ['The Last Letter', 'b0', 'd1', 'Jonah found a letter in an abandoned survey office. Read it for clues about Elias’s family.', 'The letter names a military operation and its company sponsors.'],
  ['Forgotten Soldiers', 'f1', 'b1', 'Former soldiers are scattered across logging and mining camps. Gather their accounts.', 'The veterans provide testimony about Whitmore’s private forces.'],
  ['The Price of Loyalty', 'b2', 's0', 'Clara sends a message from Saint Denis. Reunite at the grand hotel.', 'The evidence confirms Whitmore orchestrated the operation that destroyed Elias’s home.'],
  ['The Resistance', 'r3', 'r0', 'Ranchers and workers meet at the oasis. Bring their testimony to the valley camp.', 'A coalition forms around the displaced families.'],
  ['The Railroad War', 'b3', 'd3', 'Compare supply records at the mountain and desert stations.', 'The coalition interrupts the company’s supply contracts.'],
  ['The Great Heist', 's3', 's1', 'The freight house holds a trail to the company fortune. Follow it to the office.', 'The company fortune is recovered and its ownership is disputed.'],
  ['The Governor’s Secret', 's2', 's0', 'Collect the governor’s signed orders and bring them to the hotel witnesses.', 'The orders expose the political conspiracy.'],
  ['The Final Betrayal', 'r4', 's1', 'Samuel’s intentions are clear at last. Decide what to protect before the meeting.', 'Samuel reveals his plan to take the fortune for himself.'],
  ['No Turning Back', 's1', 's3', 'The coalition gathers at the company office. Coordinate the evacuation of witnesses to the freight house.', 'The headquarters falls and Samuel disappears with the money. Whitmore prepares to flee.'],
  ['The Last Frontier', 'd2', 'f2', 'Samuel’s trail crosses the canyon settlement and leads north to the lake.', 'Jonah finds a fresh trail through the wilderness.'],
  ['A Brother’s Sin', 'f2', 'b2', 'A message draws Elias to the waterfall camp. Hear Samuel’s account.', 'Samuel admits he feared losing everything and chose power.'],
  ['The Iron Kingdom', 's2', 's1', 'The company fortress controls the city records. Reach the office with the witnesses.', 'The fortress’s records establish Whitmore’s crimes.'],
  ['The Last Train', 's3', 'd3', 'Whitmore is leaving by rail. Alert the desert station and arrange an interception.', 'The train is stopped and the fortune is secured.'],
  ['Blood on the Frontier', 's1', 's2', 'Bring the evidence before the territory and confront Whitmore’s claims.', 'The public record can no longer be buried.'],
  ['The Last Goodbye', 'r3', 'r4', 'Return to the oasis and weigh the choices that shaped the journey.', 'The fate of Elias, Samuel and the frontier is decided.'],
];
const actions = [
  'Read the hotel register', 'Shelter the rancher', 'Reunite with Samuel', 'Prepare the escape route',
  'Compare the sheriff’s accounts', 'Recover the transport documents', 'Trace Jonah’s brother',
  'Help the ranch family', 'Hear the gambler’s information', 'Compare the freight manifests',
  'Follow Clara’s message', 'Guide the residents to shelter', 'Read the guest list', 'Meet Clara',
  'Recover the ledger', 'Question the courier', 'Choose the town’s ally', 'Attend Samuel’s meeting',
  'Escape to the homestead', 'Find shelter and provisions', 'Ask Jonah for help', 'Read the last letter',
  'Gather the veterans’ testimony', 'Reunite with Clara', 'Unite the ranchers', 'Interrupt the supply contracts',
  'Recover the company fortune', 'Expose the signed orders', 'Choose what to protect', 'Evacuate the witnesses',
  'Follow Samuel’s trail', 'Hear Samuel’s account', 'Secure the company records', 'Alert the station',
  'Present the evidence', 'Decide the frontier’s future',
];
const endings: Record<string, string> = {
  Redemption: 'Elias saves Samuel, exposes Whitmore and returns the fortune to the displaced families. He leaves the outlaw life behind.',
  'The Outlaw King': 'Elias takes the fortune and leadership of the gang. The frontier fears his name, and his closest allies leave him.',
  'The Last Ride': 'Elias gives his life to save Clara and the survivors. His story becomes part of frontier history.',
};

export type StoryProgress = { mission: number; step: number; mercy: number; ambition: number; ending: string };
export type StoryChoice = { label: string; mercy: number; ambition: number; ending?: string };
export const decisions: Record<number, StoryChoice[]> = {
  3: [{ label: 'Put the camp’s safety first', mercy: 1, ambition: 0 }, { label: 'Protect the gang’s valuables', mercy: 0, ambition: 1 }],
  7: [{ label: 'Escort the family to safety', mercy: 1, ambition: 0 }, { label: 'Secure the ranch deed for the gang', mercy: 0, ambition: 1 }],
  16: [{ label: 'Help the local resistance', mercy: 1, ambition: 0 }, { label: 'Make a deal with the sheriff', mercy: 0, ambition: 1 }],
  23: [{ label: 'Put Clara’s safety first', mercy: 1, ambition: 0 }, { label: 'Keep the company records', mercy: 0, ambition: 1 }],
  28: [{ label: 'Warn Clara about Samuel', mercy: 1, ambition: 0 }, { label: 'Negotiate for a share', mercy: 0, ambition: 1 }],
  35: [
    { label: 'Redemption · Return the fortune to the families', mercy: 0, ambition: 0, ending: 'Redemption' },
    { label: 'The Outlaw King · Claim the gang’s fortune', mercy: 0, ambition: 0, ending: 'The Outlaw King' },
    { label: 'The Last Ride · Sacrifice yourself for Clara', mercy: 0, ambition: 0, ending: 'The Last Ride' },
  ],
};
function site(id: Site): { position: THREE.Vector3; name: string } {
  const local = core[id];
  if (local) return { position: new THREE.Vector3(local[0], heightAt(local[0], local[1]), local[1]), name: local[2] };
  const region = ({ b: 'blackwood', d: 'desert', s: 'saint', f: 'frost' } as const)[id[0] as 'b' | 'd' | 's' | 'f'];
  const index = Number(id[1]);
  return { position: regionalSite(region, index), name: REGION_SITES[region][index]! };
}
export class FrontierStory {
  readonly progress: StoryProgress;
  private targetKey = '';
  private cachedTarget?: ReturnType<typeof site>;
  constructor(saved?: Partial<StoryProgress>) {
    const number = (n: unknown, max: number): number => Number.isInteger(n) && Number(n) >= 0 ? Math.min(max, Number(n)) : 0;
    this.progress = { mission: number(saved?.mission, missions.length), step: number(saved?.step, 1), mercy: number(saved?.mercy, 20), ambition: number(saved?.ambition, 20), ending: typeof saved?.ending === 'string' ? saved.ending : '' };
  }
  get complete(): boolean { return this.progress.mission >= missions.length; }
  get current(): Mission | undefined { return missions[this.progress.mission]; }
  get target(): ReturnType<typeof site> | undefined {
    const key = `${this.progress.mission}:${this.progress.step}`;
    if (key !== this.targetKey) {
      this.targetKey = key;
      this.cachedTarget = this.current ? site(this.current[this.progress.step ? 2 : 1]) : undefined;
    }
    return this.cachedTarget;
  }
  interaction(p: THREE.Vector3): string | undefined {
    const target = this.target;
    if (!target || Math.abs(p.y - target.position.y) > 2.2 || Math.hypot(p.x - target.position.x, p.z - target.position.z) > 3.0) return undefined;
    return this.progress.step ? 'Resolve ' + this.current![0] : 'Begin ' + this.current![0];
  }
  heading(): string { return this.complete ? 'Epilogue' : 'Chapter ' + ['I', 'II', 'III', 'IV', 'V', 'VI'][Math.floor(this.progress.mission / 6)] + ' · ' + chapters[Math.floor(this.progress.mission / 6)]; }
  objective(): string { return this.complete ? 'Epilogue · ' + this.progress.ending : this.current![0] + ' · ' + this.target!.name; }
  advance(choice?: StoryChoice): string {
    if (this.complete) return '';
    const mission = this.current!;
    if (!this.progress.step) { this.progress.step = 1; return mission[3]; }
    if (choice) { this.progress.mercy += choice.mercy; this.progress.ambition += choice.ambition; if (choice.ending) this.progress.ending = choice.ending; }
    this.progress.mission++; this.progress.step = 0;
    return choice?.ending ? endings[choice.ending] ?? mission[4] : mission[4];
  }
  options(): StoryChoice[] | undefined { return this.progress.step ? decisions[this.progress.mission] : undefined; }
  text(): string { return this.current?.[3] ?? ''; }
  action(): string { return actions[this.progress.mission] ?? ''; }
  recommendation(): string {
    return this.progress.mercy > this.progress.ambition ? 'Your past choices favor redemption.' :
      this.progress.ambition > this.progress.mercy ? 'Your past choices favor the outlaw path.' : 'Your past choices leave the outcome open.';
  }
  cast(): string[] {
    const i = this.progress.mission;
    if (this.complete) return [];
    if ([2, 3, 5, 17, 28, 31].includes(i)) return ['Samuel'];
    if ([10, 13, 23, 28, 35].includes(i)) return ['Clara'];
    if ([6, 20, 21, 22, 30].includes(i)) return ['Jonah'];
    if ([12, 14, 27, 32, 34].includes(i)) return ['Silas'];
    return [];
  }
  journal(): Array<{ title: string; status: string }> {
    return missions.map((m, i) => ({ title: (i + 1) + ' · ' + m[0], status: i < this.progress.mission ? 'COMPLETE' : i === this.progress.mission ? 'ACTIVE' : 'LOCKED' }));
  }
}
