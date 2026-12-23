import { createFrontierSkills } from './frontierSkills';
import { addFrontierProps, addImportedStagecoach, rollWagonCart, type WagonHorse } from './world/frontierProps';
import { addImportedFrontierAssets, addImportedPineCreekAssets, createImportedStoryCharacters, type ImportedBuildingPlacement } from './world/importedFrontierAssets';
import { UploadedFrontierAssets } from './world/uploadedFrontierAssets';
import * as THREE from 'three';
import { createEngine } from './engine/renderer';
import { GroundCollision } from './engine/groundCollision';
import { PointLightBudget } from './engine/pointLightBudget';
import { batchStaticScene } from './engine/staticBatcher';
import { configureAssetLoader } from './graphics/assetLoader';
import { PhysicsWorld } from './engine/physics';
import { advanceActor, createEnemy, createFirstPersonWeaponModel, createPlayer, disposeWeaponModel, loadActorModel, setAimPose, setCrouchPose, setHeldWeapon, setIdleMotion, setJumpPose, setMountedPose, type Actor, type ActorModel } from './entities/characters';
import { BedRest } from './entities/bedRest';
import { equipWardrobe, wardrobeStyles, type WardrobeId } from './entities/characters';
import { swimStroke } from './entities/swimming';
import { Cinematic } from './engine/cinematic';
import { FrontierLife, type Allegiance, type FrontierProgress } from './world/frontierLife';
import { Wildlife, ranchLocation, type WildlifeSave } from './world/wildlife';
import { WinterActivities, type WinterRide } from './world/winterActivities';
import { buildStablePaddocks } from './world/stablePaddocks';
import { Garden, crops, gardenItems, itemNames, recipes, seedFor, type GardenInteraction, type GardenSave } from './world/garden';
import { CINDERWASH_STABLES, FARM, PINECREEK_TOWN, WILLOW_CAMP, WILLOW_CAMP_TENTS } from './world/landscape';
import { animateHorse, createHorse, horseCoats, setHorseCoat, type Horse, type HorseCoatId } from './entities/horse';
import { civilianJobs, type StableProgress } from './world/civilianJobs';
import { buyStableHorse, selectStableHorse } from './world/stableMarket';
import { createImpact, createMuzzleFlash, makeGunshot, makeReloadSound, WEAPONS } from './combat/weapons';
import { buildSettlement, tickSettlement, type BuildingInterior, type GroundCollider, type WorkerSpawn } from './world/settlement';
import { Railway, type RailAction, type RailProgress } from './world/railway';
import { StationBoats } from './world/stationBoats';
import { CountyLife, type CountyAction, type CountySave } from './world/county';
import { InteriorDesign } from './world/interiors';
import { WORLD_LIMIT } from './world/regions';
import { FrontierStory, type StoryChoice, type StoryProgress } from './world/story';
import { REGIONS, OASIS } from './world/landscape';
import { addNaturalTrees, createTerrain, createWorldRefs, setWaterTime, setupLighting, waterLevelAt } from './world/terrain';
import type { Enemy, GameElements, InputState, PlayerStats, WorldRefs } from './types';
import './style.css';

const isViteDevServer = document.querySelector('script[src*="/src/main.ts"]') !== null;
if (isViteDevServer && 'serviceWorker' in navigator) {
  // A previously installed production worker can keep serving an old game
  // bundle on localhost, making map fixes appear to do nothing. Remove that
  // worker and its app cache, then load the live Vite modules once more.
  void navigator.serviceWorker.getRegistrations().then(async (registrations) => {
    if (!registrations.length) return;
    await Promise.all(registrations.map((registration) => registration.unregister()));
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith('dust-daybreak-')).map((name) => caches.delete(name)));
    const reloadKey = 'dust-daybreak-vite-worker-removed-v1';
    if (sessionStorage.getItem(reloadKey) !== '1') {
      sessionStorage.setItem(reloadKey, '1');
      window.location.reload();
    }
  }).catch((error) => console.warn('Could not remove the stale local game cache.', error));
} else if (!isViteDevServer && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(error => console.warn('Offline caching could not start.', error));
  });
}

const SAVE_KEY = 'dust-and-daybreak-save-v2';
const CAMP_LEDGER_KEY = 'dust-and-daybreak-camp-ledger-v1';
const STARTER_LOOK_KEY = 'dust-and-daybreak-reference-look-v4';
const host = document.getElementById('game')!;
const engine = createEngine(host);
configureAssetLoader(engine.renderer);
const { scene, camera, renderer, focusGrade } = engine;
const physics = new PhysicsWorld();
physics.attach(scene);
const world: WorldRefs = createWorldRefs(scene);
const uploadedFrontierAssets = new UploadedFrontierAssets(scene, (x, z) => world.terrainHeight(x, z));
const campLedgerPosition = new THREE.Vector3(world.campPosition.x + 5, world.terrainHeight(world.campPosition.x + 5, world.campPosition.z + 2), world.campPosition.z + 2);
const ledgerTable = new THREE.Group();
const ledgerWood = new THREE.MeshStandardMaterial({ color: '#533a28', roughness: 0.78 });
const ledgerCover = new THREE.MeshStandardMaterial({ color: '#5b3025', roughness: 0.9 });
const ledgerBrass = new THREE.MeshStandardMaterial({ color: '#bb9656', metalness: 0.68, roughness: 0.34 });
const ledgerTop = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.12, 0.82), ledgerWood);
ledgerTop.position.y = 0.9; ledgerTable.add(ledgerTop);
for (const x of [-0.49, 0.49]) for (const z of [-0.29, 0.29]) {
  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.9, 0.09), ledgerWood); leg.position.set(x, 0.45, z); ledgerTable.add(leg);
}
const ledgerBook = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.08, 0.3), ledgerCover);
ledgerBook.position.set(0.05, 1, 0); ledgerTable.add(ledgerBook);
const ledgerClasp = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.09, 0.035), ledgerBrass);
ledgerClasp.position.set(0.05, 1.02, 0.155); ledgerTable.add(ledgerClasp);
ledgerTable.position.copy(campLedgerPosition);
ledgerTable.traverse(object => { if (object instanceof THREE.Mesh) { object.castShadow = true; object.receiveShadow = true; } });
scene.add(ledgerTable);
const terrainObstacles = createTerrain(scene);
const interiorDesign = new InteriorDesign(scene);
const settlement = buildSettlement(scene, world, interiorDesign);
const buildingColliders = settlement.walls;
buildingColliders.push(...terrainObstacles);
const buildingInteriors = settlement.interiors;
const upperHotelInterior: BuildingInterior | undefined = buildingInteriors[0]
  ? { ...buildingInteriors[0], door: new THREE.Vector3(-18, 9.2, -27 + 12 * 0.415) }
  : undefined;
const lighting = setupLighting(scene, renderer);
const clock = new THREE.Clock();
const raycaster = new THREE.Raycaster();
const aimPoint = new THREE.Vector2(0, 0);

const el = (id: string): HTMLElement => document.getElementById(id)!;
const elements: GameElements = {
  hud: el('hud'), titleScreen: el('titleScreen'), pauseScreen: el('pauseScreen'), mapScreen: el('mapScreen'),
  prompt: el('prompt'), promptText: el('promptText'), message: el('message'), objective: el('objective'),
  crosshair: el('crosshair'), ammo: el('ammo'), money: el('money'), healthFill: el('healthFill'),
  staminaFill: el('staminaFill'), focusFill: el('focusFill'), wanted: el('wanted'), mapPlayer: el('mapPlayer'), bigMapPlayer: el('bigMapPlayer'),
};

const stats: PlayerStats = {
  health: 100, stamina: 100, focus: 100, cash: 24.5, ammo: 6, reserve: 36, honor: 0,
  wanted: 0, bountyAccepted: false, bountyPaid: false, kills: 0, weapon: 0,
};
const clips = WEAPONS.map(weapon => weapon.mag);
const reserves = WEAPONS.map(weapon => weapon.reserve);
const inventory = { medicalKits: 2, provisions: 3, tonics: 2 };
const wardrobe: { owned: WardrobeId[]; equipped: WardrobeId } = { owned: ['frontier-ranger'], equipped: 'frontier-ranger' };
const retiredWardrobeMap: Record<string, WardrobeId> = {
  'dust-daybreak-duster': 'prairie-drover',
  'blackwood-ranger': 'homestead-hand',
  'whitewater-scout': 'river-trapper',
  'fringed-trailcoat': 'buckskin-pathfinder',
  'shadow-rider': 'stage-guard',
  'high-country-vest': 'copper-wrangler',
  'vaquero-serape': 'sierra-serape',
  'marshals-charge': 'territorial-deputy',
  'riverboat-gambler': 'county-doctor',
  'blue-star-deputy': 'prairie-drover',
  'cartridge-vest': 'copper-wrangler',
  'cream-rangehand': 'river-trapper',
  'tan-trail-vest': 'buckskin-pathfinder',
  'blue-bandit': 'homestead-hand',
};
function currentWardrobeId(id: string | undefined): WardrobeId | undefined {
  if (!id) return undefined;
  return wardrobeStyles.find(style => style.id === id)?.id ?? retiredWardrobeMap[id];
}
const stable: StableProgress = { owned: ['original'], equipped: 'original', job: null };
const wagonHorses: WagonHorse[] = addFrontierProps(scene, (x, z) => world.terrainHeight(x, z));
const stableX=CINDERWASH_STABLES.x+7.5, stableZ=CINDERWASH_STABLES.z+16;
const stablePosition = new THREE.Vector3(stableX,world.terrainHeight(stableX,stableZ),stableZ);
const jobTargets = civilianJobs.map(job=>new THREE.Vector3(job.x,world.terrainHeight(job.x,job.z),job.z));
const clothierPosition = new THREE.Vector3(-61, world.terrainHeight(-61, 49), 49);
let campLedger = { ammo: false, medical: false, stew: false };
let fortifiedTime = 0;
try {
  const savedLedger = JSON.parse(localStorage.getItem(CAMP_LEDGER_KEY) ?? 'null') as Partial<typeof campLedger> | null;
  if (savedLedger) campLedger = { ammo: savedLedger.ammo === true, medical: savedLedger.medical === true, stew: savedLedger.stew === true };
} catch { /* Ignore a corrupt optional ledger save. */ }
const deadSeeds = new Set<number>();
type SideContract = { title: string; description: string; x: number; z: number; reward: number };
const sideContracts: SideContract[] = [
  { title: 'The Missing Mail', description: 'Recover the stagecoach satchel', x: -106, z: -108, reward: 24 },
  { title: 'Medicine for Willow Camp', description: 'Find the doctor’s supply crate', x: WILLOW_CAMP.x - 8, z: WILLOW_CAMP.z + 12, reward: 32 },
  { title: 'A Wire Gone Quiet', description: 'Recover the telegraph repair kit', x: 12, z: -119, reward: 28 },
  { title: 'The Rancher’s Claim', description: 'Bring back the lost land deed', x: 214, z: -102, reward: 38 },
  { title: 'Supplies for the Crossing', description: 'Find the provision barrel at the crossing camp', x: 190, z: 38, reward: 34 },
  { title: 'The Surveyor’s Return', description: 'Recover the Blackstone ridge survey notes', x: 175, z: -205, reward: 42 },
  { title: 'Powder for the Foreman', description: 'Find the missing powder case near the mine road', x: 195, z: -185, reward: 46 },
  { title: 'Letters From Willow Camp', description: 'Retrieve the post rider’s letters at the camp', x: 156, z: 122, reward: 36 },
];
const sideContractProgress = sideContracts.map(() => 0);
let savedRail: Partial<RailProgress> | undefined;
let savedCounty: Partial<CountySave> | undefined;
let savedStory: Partial<StoryProgress> | undefined;
let savedFrontier: Partial<FrontierProgress> | undefined;
type SaveData = { stats?: Partial<PlayerStats>; clips?: number[]; reserves?: number[]; inventory?: Partial<typeof inventory>; wardrobe?: Partial<typeof wardrobe>; stable?: Partial<StableProgress>; deadSeeds?: number[]; sideContractProgress?: number[]; rail?: Partial<RailProgress>; county?: Partial<CountySave>; story?: Partial<StoryProgress>; worldTime?: number; frontier?: Partial<FrontierProgress>; wildlife?: Partial<WildlifeSave>; garden?: Partial<GardenSave>; testFundsGranted?: boolean };
let testFundsGranted = false;
let savedWildlife: Partial<WildlifeSave> | undefined;
let savedGarden: Partial<GardenSave> | undefined;
let applyReferenceStarterLook = true;
try { applyReferenceStarterLook = localStorage.getItem(STARTER_LOOK_KEY) !== 'applied'; }
catch { /* The reference look still applies for this session when storage is unavailable. */ }
try {
  const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as SaveData | null;
  testFundsGranted = saved?.testFundsGranted === true;
  savedRail = saved?.rail;
  savedCounty = saved?.county;
  savedStory = saved?.story;
  savedFrontier = saved?.frontier;
  savedWildlife = saved?.wildlife;
  savedGarden = saved?.garden;
  if (typeof saved?.worldTime === 'number' && Number.isFinite(saved.worldTime) && saved.worldTime >= 0) world.clockTime = saved.worldTime;
  if (saved?.stats) Object.assign(stats, saved.stats);
  if (saved?.stable) {
    stable.owned=horseCoats.filter(c=>c.id==='original' || saved.stable?.owned?.includes(c.id)).map(c=>c.id);
    if (saved.stable.equipped && stable.owned.includes(saved.stable.equipped)) stable.equipped=saved.stable.equipped;
    const job=saved.stable.job;
    if (typeof job==='number' && Number.isInteger(job) && job>=0 && job<civilianJobs.length) stable.job=job;
  }
  if (Array.isArray(saved?.wardrobe?.owned)) {
    // Old catalog entries are intentionally retired. Only ids in the new
    // reference-based collection carry across a save; the new starter stays
    // available regardless of the previous wardrobe state.
    const owned = new Set<WardrobeId>(['frontier-ranger', 'prairie-drover']);
    saved.wardrobe.owned.forEach(id => {
      const current = currentWardrobeId(id);
      if (current) owned.add(current);
    });
    wardrobe.owned = wardrobeStyles.filter(style => owned.has(style.id)).map(style => style.id);
    const equipped = currentWardrobeId(saved.wardrobe.equipped);
    if (equipped && wardrobe.owned.includes(equipped)) wardrobe.equipped = equipped;
  }
  if (saved?.clips) saved.clips.forEach((value, index) => { if (Number.isFinite(value)) clips[index] = value; });
  if (saved?.reserves) saved.reserves.forEach((value, index) => { if (Number.isFinite(value)) reserves[index] = value; });
  if (saved?.inventory) {
    for (const key of Object.keys(inventory) as Array<keyof typeof inventory>) {
      const value = saved.inventory[key];
      if (Number.isInteger(value) && value! >= 0) inventory[key] = Math.min(value!, 99);
    }
  }
  saved?.deadSeeds?.forEach((seed) => deadSeeds.add(seed));
  saved?.sideContractProgress?.forEach((value, index) => {
    if (Number.isInteger(value) && value >= 0 && value <= 3 && index < sideContractProgress.length) sideContractProgress[index] = value;
  });
} catch { /* A corrupt save starts a clean ride. */ }
if (applyReferenceStarterLook) {
  // The player had been saved in the simple shirt-and-suspenders outfit. The
  // reference duster is the new story look; shop selections still save after
  // this one-time appearance migration.
  wardrobe.equipped = 'frontier-ranger';
  try { localStorage.setItem(STARTER_LOOK_KEY, 'applied'); }
  catch { /* The duster remains equipped for this session. */ }
}

const railway = new Railway(scene, world, savedRail);
const stationBoats = new StationBoats(scene, world, false);
const county = new CountyLife(scene, world, savedCounty, interiorDesign);
// The compact frontier map uses the uploaded town GLBs instead of the old
// county railway and cable-station structures. Keep their game state isolated.
railway.setMapEnabled(false);
county.setMapEnabled(false);
// These retired maps were only hidden, leaving their old platforms, terrain,
// and attached NPC groups in memory beneath the imported upper-world map.
// Remove their scene contents outright; their disabled logic objects remain
// available for existing gameplay calls, but no lower-world meshes survive.
for (const retiredRoot of [railway.root, county.root]) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  retiredRoot.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  retiredRoot.clear();
  scene.remove(retiredRoot);
}
const wildlife = new Wildlife(scene, savedWildlife);
const winterActivities = new WinterActivities(scene);
const garden = new Garden(scene, savedGarden);
const groundCollision = new GroundCollision(buildingColliders);
const addBuildingCollider = (collider: GroundCollider): void => {
  buildingColliders.push(collider);
  groundCollision.add(collider);
};
const story = new FrontierStory(savedStory);
type TrackedRoute = 'story' | 'cable' | 'mine' | 'work';
let trackedRoute: TrackedRoute = stable.job === null ? 'story' : 'work';
let trackedTargetKey = '';
let trackedTarget: { position: THREE.Vector3; name: string } | undefined;
const routeSelect = (document.getElementById('routeSelect') ?? document.createElement('select')) as HTMLSelectElement;
routeSelect.value=trackedRoute;
routeSelect.addEventListener('change', () => {
  trackedRoute = routeSelect.value as TrackedRoute;
  trackedTargetKey = '';
  drawHud();
});
function currentGuideTarget(): { position: THREE.Vector3; name: string } | undefined {
  if (trackedRoute === 'story') return story.target;
  if (trackedRoute === 'work') {
    if (stable.job !== null) return {position:jobTargets[stable.job]!,name:civilianJobs[stable.job]!.destination};
    trackedRoute='story'; routeSelect.value='story'; return story.target;
  }
  const key = `${trackedRoute}:${county.progress.cable}:${county.progress.mine}`;
  if (key !== trackedTargetKey) {
    trackedTargetKey = key;
    trackedTarget = county.guideTarget(trackedRoute);
    if (!trackedTarget) {
      trackedRoute = 'story'; routeSelect.value = 'story';
      return story.target;
    }
  }
  return trackedTarget;
}
const frontierLife = new FrontierLife(scene, world, savedFrontier);
const routeColors = { story: '#64d8a1', cable: '#c69bfa', mine: '#f18a72', work:'#e4b871' };
const activeStoryCast = new Set<string>();
let cachedStoryMission = -1;
// CountyLife still stages legacy furniture while its disabled constructor
// runs. Those batches are independent of county.root, so building them here
// would reintroduce old map props under the imported upper-world town.
// Imported GLB interiors create their own furniture when entered.
const pointLightBudget = new PointLightBudget(scene, 6);
const travelDestinations: Array<{ name: string; x: number; z: number; yaw?: number }> = [
  { name: 'Cinderwash Main Street', x: 0, z: 0 },
  { name: PINECREEK_TOWN.name, x: PINECREEK_TOWN.x, z: PINECREEK_TOWN.z },
  { name: CINDERWASH_STABLES.name, x: stableX, z: stableZ },
  { name: 'Willow Ranch', x: ranchLocation.x, z: ranchLocation.z + 2 },
  { name: 'Willow Camp', x: world.campPosition.x, z: world.campPosition.z },
  { name: FARM.name, x: FARM.x, z: FARM.z + 6 },
  { name: 'Red Wash Canyon', x: world.canyonPosition.x, z: world.canyonPosition.z },
  { name: 'Frostfang Snowboard Run', x: winterActivities.snowboardStation.x, z: winterActivities.snowboardStation.z },
  { name: 'Frostfang Wolf Sled', x: winterActivities.sledStation.x, z: winterActivities.sledStation.z },
  { name: OASIS.name, x: OASIS.x, z: OASIS.z + 21 },
];
for (const mapId of ['map', 'countyMap']) {
  const map = el(mapId);
  for (const place of travelDestinations) {
    const marker=document.createElement('span'); marker.className='service-map-marker';
    marker.style.left=(50+place.x/WORLD_LIMIT*45)+'%'; marker.style.top=(50+place.z/WORLD_LIMIT*45)+'%';
    marker.title=place.name; if(mapId==='countyMap') marker.textContent=place.name;
    map.appendChild(marker);
  }
}
const regionalPlayer = document.getElementById('regionalPlayer')!;
const regionalWaypoint = document.getElementById('regionalWaypoint')!;
function placeWorldMapMarker(marker: HTMLElement, x: number, z: number): void {
  // The map is geographic: world X runs west/east and world Z runs north/south.
  marker.style.left = `${THREE.MathUtils.clamp(50 + x / WORLD_LIMIT * 45, 3, 97)}%`;
  marker.style.top = `${THREE.MathUtils.clamp(50 + z / WORLD_LIMIT * 45, 3, 97)}%`;
}
const regionalMap = el('regionalMap');
el('worldRegionLabels').textContent = 'CINDERWASH  ·  PINE CREEK  ·  OPEN RANGE';
function addMapSpawnPoint(name: string, x: number, z: number, biome: string): void {
  const marker = document.createElement('button');
  marker.type = 'button';
  marker.className = 'regional-site-dot';
  marker.dataset.biome = biome;
  marker.title = `${name} · Click to teleport`;
  marker.setAttribute('aria-label', `Teleport to ${name}`);
  marker.addEventListener('click', () => teleportToMapSite(x, z, name));
  placeWorldMapMarker(marker, x, z);
  regionalMap.appendChild(marker);
}
for (const place of travelDestinations) {
  const biome = place.name === PINECREEK_TOWN.name ? 'forest' : 'plains';
  addMapSpawnPoint(place.name, place.x, place.z, biome);
}
const placeLegend = document.createElement('p');
placeLegend.className = 'county-place-legend';
placeLegend.textContent = travelDestinations.map((place, index) => (index + 1) + ' ' + place.name).join(' · ');
el('countyMap').insertAdjacentElement('afterend', placeLegend);

const input: InputState = { keys: new Set<string>(), mouse: { left: false, right: false }, cameraYaw: 0, cameraPitch: 0.1, locked: false, deadEye: false, eagleEye: false };
let actorModel: ActorModel;
let player: Actor | undefined;
type OutfitPreview = { scene: THREE.Scene; camera: THREE.PerspectiveCamera; actor: Actor };
let outfitPreview: OutfitPreview | undefined;
let outfitPreviewYaw = 0.18;
let outfitPreviewDistance = 4.1;
let outfitPreviewDragX: number | undefined;
let horse: Horse;
let horsePaddocks: ReturnType<typeof buildStablePaddocks> | undefined;
let updateNaturalTreeLod: (focus: THREE.Vector3) => void = () => {};
let enemies: Enemy[] = [];
type TownResident = WorkerSpawn & {
  actor: Actor;
  post: THREE.Vector3;
  deputyCooldown: number;
  play?: number;
};
let townfolk: TownResident[] = [];
let deputiesCalledOut = false;
let gameReady = false;
let started = false;
let weaponWheelOpen = false;
let paused = false;
let mapOpen = false;
let serviceOpen = false;
const bedRest = new BedRest();
const cinematic = new Cinematic();
let campResting = false;
let mounted = false;
let mountedWagonHorseIndex: number | undefined;
const skills = createFrontierSkills({ notify, stats, inventory: { get provisions() { return inventory.provisions; }, set provisions(value) { inventory.provisions = value; } } });
let crouchBlend = 0;
let firstPersonWeapon: THREE.Group | undefined;
let horseCalled = false;
let horseHeading = 0;
let horseAvoidSide = 1;
let jumpHeight = 0;
let jumpVelocity = 0;
let swimming = false;
let swimBlend = 0;
let swimExitLock = 0;
let inspectHorse = false;
const storyCast = new Map<string, THREE.Group>();
type ImportedInterior = {
  name: string;
  exterior: THREE.Object3D;
  room: THREE.Group;
  bounds: BuildingInterior;
  outside: THREE.Vector3;
  inside: THREE.Vector3;
  heading: number;
  doorPivot: THREE.Group;
  doorCollider: GroundCollider;
  doorOpen: boolean;
};
const importedInteriors: ImportedInterior[] = [];
let activeImportedInterior: ImportedInterior | undefined;
let shotCooldown = 0;
let reloadTime = 0;
let messageTime = 0;
let autosaveTime = 0;
let uiRefreshTime = 0;
let fpsFrameCount = 0;
let fpsSampleTime = 0;
let pendingPerfText = '';
let renderScale = engine.getRenderScale();
let slowPerformanceTime = 0;
let stablePerformanceTime = 0;
let staticMeshesMerged = 0;
let lastMouseX = 0;
let lastMouseY = 0;
let journalContent = '';
const playerVelocity = new THREE.Vector3();
const enemyDifference = new THREE.Vector3();
const townfolkDirection = new THREE.Vector2();
const resolvedHorsePosition = new THREE.Vector2();
const townCenterX = 0;
const townCenterZ = -22;
const cameraWallCandidates: typeof buildingColliders = [];
const movementForward = new THREE.Vector3();
const movementRight = new THREE.Vector3();
const movementInput = new THREE.Vector3();
const resolvedPlayerPosition = new THREE.Vector2();
const targetAssistPoint = new THREE.Vector3();
const targetProjectedPoint = new THREE.Vector3();
const targetBestPoint = new THREE.Vector3();
const deadEyeMarkPosition = new THREE.Vector3();
const targetMeshes: THREE.Object3D[] = [];
const collectEnemyTargetMesh = (object: THREE.Object3D): void => { if (object instanceof THREE.Mesh) targetMeshes.push(object); };
const cameraTarget = new THREE.Vector3();
const cameraDesired = new THREE.Vector3();
const cameraPathVector = new THREE.Vector3();
const cameraPathPoint = new THREE.Vector3();
const cameraPathPosition = new THREE.Vector3();
const cameraPositionOffset = new THREE.Vector3();
const cameraPathResult = { position: cameraPathPosition, blocked: false };
const horseToPlayer = new THREE.Vector3();
const horseCandidate = new THREE.Vector2();
let focusShotTarget: Enemy | undefined;
let shotBlockers: THREE.Object3D[] = [];
let practiceActive = false;
let practiceShots = 0;
let practiceHits = 0;
const rangeTargets: THREE.Mesh[] = [];
const rangePosition = new THREE.Vector3(-67, world.terrainHeight(-67, 39), 39);
const deadEyeMarker = document.createElement('div');
deadEyeMarker.className = 'dead-eye-target hidden';
deadEyeMarker.textContent = '×';
document.body.appendChild(deadEyeMarker);
const exitGuide = document.createElement('div');
exitGuide.className = 'exit-guide hidden';
document.body.appendChild(exitGuide);
const storyGuide = document.createElement('div');
storyGuide.className = 'story-guide hidden';
elements.objective.querySelector('div')?.appendChild(storyGuide);
const storyWaypoints = [el('miniStoryWaypoint'), el('bigStoryWaypoint')];
const routeLines = ['map','countyMap'].map(id => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 100 100'); svg.setAttribute('preserveAspectRatio','none'); svg.classList.add('map-route');
  const line = document.createElementNS('http://www.w3.org/2000/svg','line');
  svg.appendChild(line); el(id).appendChild(svg); return line;
});
for (const id of ['map','countyMap']) {
  const board = document.createElement('span'); board.className='map-notice'; board.textContent='◆'; board.title='Bounty board';
  board.style.left=`${50+world.boardPosition.x/WORLD_LIMIT*45}%`; board.style.top=`${50+world.boardPosition.z/WORLD_LIMIT*45}%`; el(id).appendChild(board);
}
const performanceOverlay = document.createElement('div');
performanceOverlay.id = 'performanceOverlay';
performanceOverlay.textContent = 'FPS -- · -- ms';
Object.assign(performanceOverlay.style, {
  position: 'fixed', top: '12px', right: '12px', zIndex: '1000', display: 'block',
  padding: '6px 9px', border: '1px solid rgba(216,190,143,.45)',
  background: 'rgba(14,16,15,.78)', color: '#e9d8b2', font: '12px monospace',
  pointerEvents: 'none',
});
document.body.appendChild(performanceOverlay);

type GraphicsPreset = 'ultra' | 'high' | 'medium' | 'low' | 'custom';
type GraphicsLevel = 'low' | 'medium' | 'high' | 'ultra';
type AtmosphereLevel = 'off' | 'low' | 'medium' | 'high';
type GraphicsSettings = {
  preset: GraphicsPreset;
  scale: number;
  shadows: GraphicsLevel;
  textures: 'low' | 'medium' | 'high';
  distance: number;
  foliage: number;
  atmosphere: AtmosphereLevel;
  antialias: boolean;
  fpsLimit: number;
  adaptive: boolean;
};
const GRAPHICS_KEY = 'dust-and-daybreak-graphics-v3';
const baseGraphics: GraphicsSettings = {
  preset: 'medium', scale: 85, shadows: 'medium', textures: 'medium', distance: 520,
  foliage: 42, atmosphere: 'medium', antialias: false, fpsLimit: 60, adaptive: true,
};
function readGraphicsSettings(): GraphicsSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(GRAPHICS_KEY) ?? 'null') as Partial<GraphicsSettings> | null;
    if (!saved) return { ...baseGraphics };
    return {
      preset: ['ultra', 'high', 'medium', 'low', 'custom'].includes(String(saved.preset)) ? saved.preset as GraphicsPreset : 'medium',
      scale: THREE.MathUtils.clamp(Number(saved.scale) || baseGraphics.scale, 50, 100),
      shadows: ['low', 'medium', 'high', 'ultra'].includes(String(saved.shadows)) ? saved.shadows as GraphicsLevel : 'medium',
      textures: ['low', 'medium', 'high'].includes(String(saved.textures)) ? saved.textures as GraphicsSettings['textures'] : 'medium',
      distance: THREE.MathUtils.clamp(Number(saved.distance) || baseGraphics.distance, 260, 1000),
      foliage: THREE.MathUtils.clamp(Number(saved.foliage) || baseGraphics.foliage, 25, 100),
      atmosphere: ['off', 'low', 'medium', 'high'].includes(String(saved.atmosphere)) ? saved.atmosphere as AtmosphereLevel : 'medium',
      antialias: saved.antialias === true,
      fpsLimit: [0, 30, 60, 90, 120].includes(Number(saved.fpsLimit)) ? Number(saved.fpsLimit) : 60,
      adaptive: saved.adaptive === true,
    };
  } catch { return { ...baseGraphics }; }
}
let graphics = readGraphicsSettings();
let lastPresentedAt = 0;
let textureFilterRefresh = 0;
let lastTextureFiltering: GraphicsSettings['textures'] | null = null;
const graphicsScreen = el('graphicsScreen');
const graphicsControls = {
  preset: el('graphicsPreset') as HTMLSelectElement,
  scale: el('graphicsScale') as HTMLInputElement,
  scaleValue: el('scaleValue'),
  shadows: el('graphicsShadows') as HTMLSelectElement,
  textures: el('graphicsTextures') as HTMLSelectElement,
  distance: el('graphicsDistance') as HTMLInputElement,
  distanceValue: el('distanceValue'),
  foliage: el('graphicsFoliage') as HTMLInputElement,
  foliageValue: el('foliageValue'),
  atmosphere: el('graphicsAtmosphere') as HTMLSelectElement,
  antialias: el('graphicsAA') as HTMLInputElement,
  fps: el('graphicsFps') as HTMLSelectElement,
  adaptive: el('graphicsAdaptive') as HTMLInputElement,
};
function refreshTextureFiltering(force = false): void {
  if (!force && lastTextureFiltering === graphics.textures) return;
  lastTextureFiltering = graphics.textures;
  const supported = engine.getMaximumAnisotropy();
  const desired = graphics.textures === 'low' ? 1 : graphics.textures === 'medium' ? 4 : supported;
  scene.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      const values = material as THREE.Material & Record<string, unknown>;
      for (const value of Object.values(values)) {
        if (value instanceof THREE.Texture) {
          const anisotropy = Math.min(supported, desired);
          if (value.anisotropy !== anisotropy) { value.anisotropy = anisotropy; value.needsUpdate = true; }
        }
      }
    }
  });
}
function syncGraphicsControls(): void {
  graphicsControls.preset.value = graphics.preset;
  graphicsControls.scale.value = String(graphics.scale);
  graphicsControls.shadows.value = graphics.shadows;
  graphicsControls.textures.value = graphics.textures;
  graphicsControls.distance.value = String(graphics.distance);
  graphicsControls.foliage.value = String(graphics.foliage);
  graphicsControls.atmosphere.value = graphics.atmosphere;
  graphicsControls.antialias.checked = graphics.antialias;
  graphicsControls.fps.value = String(graphics.fpsLimit);
  graphicsControls.adaptive.checked = graphics.adaptive;
  graphicsControls.scaleValue.textContent = `${graphics.scale}%`;
  graphicsControls.distanceValue.textContent = `${graphics.distance} m`;
  graphicsControls.foliageValue.textContent = `${graphics.foliage}%`;
}
function applyGraphicsSettings(save = true): void {
  renderScale = engine.setRenderScale(engine.getMaximumRenderScale() * graphics.scale / 100);
  renderer.shadowMap.enabled = true;
  const shadowPixels: Record<GraphicsLevel, number> = { low: 512, medium: 1024, high: 1536, ultra: 2048 };
  const shadowSize = shadowPixels[graphics.shadows];
  if (lighting.sun.shadow.mapSize.x !== shadowSize || lighting.sun.shadow.mapSize.y !== shadowSize) {
    lighting.sun.shadow.map?.dispose();
    lighting.sun.shadow.map = null;
    lighting.sun.shadow.mapSize.set(shadowSize, shadowSize);
    lighting.sun.shadow.camera.updateProjectionMatrix();
  }
  renderer.shadowMap.needsUpdate = true;
  camera.far = graphics.distance;
  camera.updateProjectionMatrix();
  const fogDensity: Record<AtmosphereLevel, number> = { off: 0, low: 0.00065, medium: 0.00115, high: 0.0019 };
  (scene.fog as THREE.FogExp2).density = fogDensity[graphics.atmosphere];
  engine.setAntialiasing(graphics.antialias);
  const foliageDensity = graphics.foliage / 100;
  scene.userData.foliageDensity = foliageDensity;
  scene.traverse(object => {
    if (!(object instanceof THREE.InstancedMesh) || object.userData.frontierFoliage !== true) return;
    const fullCount = Number(object.userData.fullFoliageCount ?? object.count);
    object.count = Math.floor(fullCount * foliageDensity);
    object.computeBoundingSphere();
  });
  updateNaturalTreeLod(player?.root.position ?? new THREE.Vector3());
  refreshTextureFiltering();
  syncGraphicsControls();
  if (save) {
    graphics.preset = graphicsControls.preset.value as GraphicsPreset;
    try { localStorage.setItem(GRAPHICS_KEY, JSON.stringify(graphics)); } catch { /* Keep settings for this session if storage is unavailable. */ }
  }
}
function saveGraphicsChange(): void {
  graphics.preset = 'custom';
  graphicsControls.preset.value = 'custom';
  graphics.scale = Number(graphicsControls.scale.value);
  graphics.shadows = graphicsControls.shadows.value as GraphicsLevel;
  graphics.textures = graphicsControls.textures.value as GraphicsSettings['textures'];
  graphics.distance = Number(graphicsControls.distance.value);
  graphics.foliage = Number(graphicsControls.foliage.value);
  graphics.atmosphere = graphicsControls.atmosphere.value as AtmosphereLevel;
  graphics.antialias = graphicsControls.antialias.checked;
  graphics.fpsLimit = Number(graphicsControls.fps.value);
  graphics.adaptive = graphicsControls.adaptive.checked;
  applyGraphicsSettings();
}
const graphicsPresets: Record<Exclude<GraphicsPreset, 'custom'>, Omit<GraphicsSettings, 'preset'>> = {
  ultra: { scale: 100, shadows: 'ultra', textures: 'high', distance: 1000, foliage: 100, atmosphere: 'high', antialias: true, fpsLimit: 0, adaptive: false },
  high: { scale: 100, shadows: 'high', textures: 'high', distance: 800, foliage: 75, atmosphere: 'high', antialias: true, fpsLimit: 60, adaptive: false },
  medium: { scale: 85, shadows: 'medium', textures: 'medium', distance: 600, foliage: 50, atmosphere: 'medium', antialias: false, fpsLimit: 60, adaptive: true },
  low: { scale: 70, shadows: 'low', textures: 'low', distance: 400, foliage: 25, atmosphere: 'low', antialias: false, fpsLimit: 30, adaptive: true },
};
function openGraphics(): void { syncGraphicsControls(); graphicsScreen.classList.remove('hidden'); document.exitPointerLock?.(); }
function closeGraphics(): void { graphicsScreen.classList.add('hidden'); }
graphicsControls.preset.addEventListener('change', () => {
  const preset = graphicsControls.preset.value as GraphicsPreset;
  if (preset === 'custom') return;
  graphics = { preset, ...graphicsPresets[preset] };
  applyGraphicsSettings();
});
for (const control of [graphicsControls.scale, graphicsControls.shadows, graphicsControls.textures, graphicsControls.distance, graphicsControls.foliage, graphicsControls.atmosphere, graphicsControls.antialias, graphicsControls.fps, graphicsControls.adaptive]) {
  control.addEventListener(control instanceof HTMLInputElement && control.type === 'range' ? 'input' : 'change', saveGraphicsChange);
}
graphicsControls.scale.addEventListener('input', () => { graphicsControls.scaleValue.textContent = `${graphicsControls.scale.value}%`; });
graphicsControls.distance.addEventListener('input', () => { graphicsControls.distanceValue.textContent = `${graphicsControls.distance.value} m`; });
graphicsControls.foliage.addEventListener('input', () => { graphicsControls.foliageValue.textContent = `${graphicsControls.foliage.value}%`; });
el('graphicsButtonTitle').addEventListener('click', openGraphics);
el('graphicsButtonPause').addEventListener('click', openGraphics);
el('graphicsClose').addEventListener('click', closeGraphics);
el('graphicsDone').addEventListener('click', closeGraphics);
syncGraphicsControls();
applyGraphicsSettings(false);

function notify(text: string, seconds = 2.5): void {
  elements.message.textContent = text;
  elements.message.classList.remove('hidden');
  messageTime = seconds;
}

function applyCountyResult(result: { message: string; cash?: number; provisions?: number; rested?: boolean }): void {
  stats.cash += result.cash ?? 0;
  inventory.provisions = Math.min(99, inventory.provisions + (result.provisions ?? 0));
  if (result.rested) { stats.health = 100; stats.stamina = 100; stats.focus = 100; }
  notify(result.message, 4);
}

function openInventory(): void {
  serviceOpen = true;
  input.keys.clear(); input.mouse.left = false; input.mouse.right = false;
  document.body.classList.remove('aiming'); document.exitPointerLock?.();
  el('inventoryScreen').classList.remove('hidden');
  let selected = '';
  const detail = el('inventoryDetail'), status = el('inventoryStatus');
  status.textContent = '';
  const draw = (): void => {
    const grid = el('inventoryGrid'), list = el('recipeList');
    grid.replaceChildren(); list.replaceChildren();
    const supplies = [
      { key: 'medicalKits' as const, label: 'Field dressings', icon: '+' },
      { key: 'provisions' as const, label: 'Provisions', icon: '◈' },
      { key: 'tonics' as const, label: 'Tonics', icon: '♜' },
    ];
    const tile = (key: string, label: string, count: number, icon: string, action?: () => void): void => {
      const b = document.createElement('button'); b.className = 'inventory-tile' + (selected === key ? ' selected' : '');
      const symbol = document.createElement('span'); symbol.className = 'item-symbol'; symbol.textContent = icon;
      const quantity = document.createElement('small'); quantity.textContent = String(count);
      const caption = document.createElement('span'); caption.className = 'item-caption'; caption.textContent = label;
      b.append(symbol, quantity, caption);
      b.addEventListener('click', () => {
        selected = key; detail.replaceChildren(document.createTextNode(label + ' · ' + count + ' in satchel.'));
        if (action && count > 0) {
          const use = document.createElement('button'); use.textContent = 'Use';
          use.addEventListener('click', () => { action(); draw(); }); detail.append(' ', use);
        }
        draw();
      });
      grid.appendChild(b);
    };
    for (const key of gardenItems) tile(key, itemNames[key], garden.progress.items[key],
      key.endsWith('Seed') ? '✦' : key === 'wood' ? '▥' : key === 'fiber' ? '≋' : '◉');
    for (const supply of supplies) tile(supply.key, supply.label, inventory[supply.key], supply.icon, () => useSupply(supply.key));
    recipes.forEach((recipe, index) => {
      const row = document.createElement('div'); row.className = 'recipe-row';
      const label = document.createElement('span');
      const cost = gardenItems.filter(k => recipe.costs[k]).map(k => `${recipe.costs[k]} ${itemNames[k]}`).join(' + ');
      label.textContent = `${recipe.name} · ${cost}`;
      const craft = document.createElement('button'); craft.textContent = 'Craft';
      craft.disabled = !garden.canCraft(index) || Boolean(recipe.supply && inventory[recipe.supply] >= 99);
      craft.addEventListener('click', () => {
        if (garden.craft(index)) {
          if (recipe.supply) inventory[recipe.supply] = Math.min(99, inventory[recipe.supply] + 1);
          status.textContent = recipe.name + ' crafted.'; saveGame(); drawHud(); draw();
        }
      });
      row.append(label, craft); list.appendChild(row);
    });
  };
  draw();
}

function openGarden(action: GardenInteraction): void {
  if (action.kind === 'bench') { openInventory(); return; }
  serviceOpen = true;
  input.keys.clear(); input.mouse.left = false; input.mouse.right = false;
  document.body.classList.remove('aiming'); document.exitPointerLock?.();
  el('serviceScreen').classList.remove('hidden');
  el('serviceEyebrow').textContent = FARM.name.toUpperCase();
  const controls = el('serviceControls'), message = el('serviceMessage');
  message.textContent = '';
  const draw = (): void => {
    const plot = garden.plot(action.index); controls.replaceChildren();
    el('serviceTitle').textContent = 'Garden bed ' + (action.index + 1);
    el('serviceDescription').textContent = !plot.crop ? 'This bed is empty. Choose seeds to plant.'
      : `${plot.crop} · ${Math.round(plot.growth / 90 * 100)}% grown · ${plot.water > 0 ? 'Watered' : 'Dry'}`;
    const add = (label: string, disabled: boolean, fn: () => string): void => {
      const b = document.createElement('button'); b.textContent = label; b.disabled = disabled;
      b.addEventListener('click', () => { message.textContent = fn(); saveGame(); draw(); }); controls.appendChild(b);
    };
    if (!plot.crop) for (const crop of crops) add(`Plant ${crop} (${garden.progress.items[seedFor[crop]]})`,
      garden.progress.items[seedFor[crop]] === 0, () => garden.plant(action.index, crop));
    else if (plot.growth >= 90) add('Harvest', false, () => garden.harvest(action.index));
    else add('Water bed', plot.water > 0, () => garden.water(action.index));
  };
  draw();
}

function openWildlife(mode: 'journal' | 'ranch' | 'animal', animalId?: number): void {
  serviceOpen = true;
  input.keys.clear(); input.mouse.left = false; input.mouse.right = false;
  document.body.classList.remove('aiming'); document.exitPointerLock?.();
  const screen = el('serviceScreen'), controls = el('serviceControls'), message = el('serviceMessage');
  screen.classList.remove('hidden'); message.textContent = '';
  const button = (label: string, action: () => void): void => {
    const item = document.createElement('button'); item.textContent = label;
    item.addEventListener('click', () => { action(); saveGame(); drawHud(); draw(); }); controls.appendChild(item);
  };
  const draw = (): void => {
    controls.replaceChildren();
    const animal = animalId === undefined ? undefined : wildlife.animal(animalId);
    if (mode === 'animal' && animal) {
      el('serviceEyebrow').textContent = 'WILDLIFE';
      el('serviceTitle').textContent = wildlife.name(animal);
      el('serviceDescription').textContent = `${animal.sex === 'female' ? 'Female' : 'Male'} · ${animal.age < 120 ? 'Young' : 'Adult'} · ${animal.status === 'owned' ? 'In your care' : 'Wild'}`;
      if (animal.status === 'wild') {
        button('Adopt', () => { message.textContent = wildlife.adopt(animal); mode = 'journal'; draw(); });
        button('Hunt for provisions', () => {
          message.textContent = wildlife.hunt(animal);
          inventory.provisions = Math.min(99, inventory.provisions + (animal.species === 'bison' || animal.species === 'elk' ? 3 : 1));
          notify(message.textContent, 3);
          closeService();
        });
      } else button(animal.following ? 'Stay here' : 'Follow me', () => { message.textContent = wildlife.toggleFollowing(animal); draw(); });
      return;
    }
    el('serviceEyebrow').textContent = mode === 'ranch' ? 'WILLOW RANCH' : 'FIELD JOURNAL';
    el('serviceTitle').textContent = mode === 'ranch' ? 'Animal ranch' : 'Wildlife journal';
    const p = player?.root.position;
    const distance = p ? Math.round(Math.hypot(p.x - ranchLocation.x, p.z - ranchLocation.z)) : 0;
    const direction = (x: number, z: number): string => {
      if (!p) return '';
      const dx = x - p.x, dz = z - p.z;
      return (Math.abs(dz) > Math.abs(dx) ? (dz < 0 ? 'north' : 'south') : (dx < 0 ? 'west' : 'east'));
    };
    const nearest = p ? wildlife.nearestWild(p) : undefined;
    const owned = wildlife.owned();
    el('serviceDescription').textContent = mode === 'ranch'
      ? `${owned.length}/16 animals in your care. Send animals to the ranch, then breed an adult male and female of the same species. Young mature after 120 seconds.`
      : `${owned.length}/16 animals in your care. Willow Ranch is ${distance} m ${direction(ranchLocation.x, ranchLocation.z)}. Visit it to breed animals.`;
    if (mode === 'journal' && nearest && p) {
      el('serviceDescription').textContent += ` Nearest wild animal: ${wildlife.name(nearest)}, ${Math.round(Math.hypot(nearest.x - p.x, nearest.z - p.z))} m ${direction(nearest.x, nearest.z)}.`;
    }
    if (mode === 'ranch') {
      if (owned.length) button('Send all animals to ranch', () => { wildlife.sendToRanch(); message.textContent = 'Your animals are at the ranch.'; draw(); });
      for (const mother of wildlife.breedingMothers()) button(`Breed ${wildlife.name(mother)} · #${mother.id}`, () => {
        message.textContent = wildlife.breed(mother.id); draw();
      });
    }
    for (const a of owned) {
      const status = a.pregnancy > 0 ? ` · birth in ${Math.ceil(a.pregnancy)}s` : a.age < 120 ? ' · young' : '';
      button(`${wildlife.name(a)} #${a.id} · ${a.sex}${status} · ${a.following ? 'Stay' : 'Follow'}`, () => {
        message.textContent = wildlife.toggleFollowing(a); draw();
      });
    }
  };
  draw();
}

function rideStableHorse(id: HorseCoatId): void {
  if (!player || !horse || mounted) return;
  const p=player.root.position;
  const rightX=Math.cos(input.cameraYaw), rightZ=-Math.sin(input.cameraYaw);
  const spot=resolveWorldPosition(p.x,p.z,p.x+rightX*1.7,p.z+rightZ*1.7,.92,p.y);
  const ground=townFloor(spot.x,spot.y,p.y) ?? world.terrainHeight(spot.x,spot.y);
  if(!selectStableHorse(stable,id)) return;
  setHorseCoat(horse,id); horsePaddocks?.setActive(id);
  horse.root.position.set(spot.x,ground,spot.y); horse.groundY=ground;
  horse.root.rotation.set(0,input.cameraYaw+Math.PI,0);
  horseCalled=false; toggleHorseMount(); saveGame(); drawHud(); closeService();
}

function openStable(preferred?: HorseCoatId): void {
  serviceOpen=true; input.keys.clear(); input.mouse.left=false; input.mouse.right=false;
  document.body.classList.remove('aiming'); document.exitPointerLock?.();
  el('serviceScreen').classList.remove('hidden');
  el('serviceEyebrow').textContent='CINDERWASH · STABLES';
  el('serviceTitle').textContent='The county stables';
  el('serviceDescription').textContent='Buy a horse to keep at the stable, or buy and ride immediately. Owned horses can be called with H after riding.';
  const controls=el('serviceControls'), message=el('serviceMessage'); message.textContent='';
  const draw=(): void=>{
    controls.replaceChildren();
    const ordered=preferred ? [...horseCoats].sort((a,b)=>Number(b.id===preferred)-Number(a.id===preferred)) : horseCoats;
    for(const coat of ordered) {
      const owned=stable.owned.includes(coat.id), equipped=stable.equipped===coat.id;
      const button=document.createElement('button');
      button.textContent=`${coat.name} · ${owned ? (equipped ? 'Ride current horse' : 'Ride') : 'Buy & ride · $'+coat.price}`;
      button.disabled=!owned && stats.cash<coat.price;
      button.style.borderLeft=`8px solid ${coat.tint}`;
      button.addEventListener('click',()=>{
        if(!owned && buyStableHorse(stable,stats,coat.id,coat.price)==='insufficient') return;
        rideStableHorse(coat.id);
      }); controls.appendChild(button);
      if(!owned) {
        const buy=document.createElement('button'); buy.textContent='Buy for stable · '+coat.name+' · $'+coat.price;
        buy.disabled=stats.cash<coat.price;
        buy.addEventListener('click',()=>{
          if(buyStableHorse(stable,stats,coat.id,coat.price)!=='purchased') return;
          saveGame(); drawHud(); draw();
          message.textContent=coat.name+' is yours. Select Ride to mount it.';
        }); controls.appendChild(buy);
      }
    }
    if(stats.cash<85) message.textContent='Cash $'+stats.cash.toFixed(2)+' · Paid deliveries are available below.';
    const jobs=document.createElement('button'); jobs.textContent=stable.job===null ? 'Browse paid deliveries' : 'View active delivery';
    jobs.addEventListener('click',openCivilianJobs); controls.appendChild(jobs);
  }; draw();
}

function openCivilianJobs(): void {
  el('serviceEyebrow').textContent='CINDERWASH · WORK ORDERS';
  el('serviceTitle').textContent='Paid deliveries';
  el('serviceDescription').textContent='Pick up a delivery at the stables, then follow its marker to collect your pay.';
  const controls=el('serviceControls'), message=el('serviceMessage'); controls.replaceChildren(); message.textContent='';
  if(stable.job!==null) {
    const job=civilianJobs[stable.job]!;
    message.textContent=`Active · ${job.name} → ${job.destination} · $${job.pay}`;
    const track=document.createElement('button'); track.textContent='Track delivery';
    track.addEventListener('click',()=>{ trackedRoute='work'; routeSelect.value='work'; saveGame(); closeService(); drawHud(); }); controls.appendChild(track);
    const cancel=document.createElement('button'); cancel.textContent='Cancel delivery';
    cancel.addEventListener('click',()=>{ stable.job=null; trackedRoute='story'; routeSelect.value='story'; saveGame(); drawHud(); openCivilianJobs(); }); controls.appendChild(cancel);
  } else civilianJobs.forEach((job,index)=>{
    const button=document.createElement('button'); button.textContent=`${job.name} → ${job.destination} · $${job.pay}`;
    button.addEventListener('click',()=>{
      stable.job=index; trackedRoute='work'; routeSelect.value='work'; saveGame(); closeService(); drawHud();
      notify('Delivery accepted. Follow the amber marker to '+job.destination+'.',4);
    }); controls.appendChild(button);
  });
  const back=document.createElement('button'); back.textContent='Back to horse catalog'; back.addEventListener('click',()=>openStable()); controls.appendChild(back);
}

function ensureOutfitPreview(): OutfitPreview | undefined {
  if (outfitPreview) { outfitPreview.actor.root.visible = true; return outfitPreview; }
  if (!actorModel) return undefined;
  const previewScene=new THREE.Scene();
  previewScene.background=new THREE.Color('#b9a184');
  previewScene.add(new THREE.HemisphereLight('#fff0d6','#574334',2.05));
  const key=new THREE.DirectionalLight('#ffe0b5',3.1); key.position.set(-2.8,4.5,4.2); previewScene.add(key);
  const fill=new THREE.DirectionalLight('#9fb6d3',1.1); fill.position.set(3,2.4,-2.2); previewScene.add(fill);
  const pedestal=new THREE.Mesh(new THREE.CylinderGeometry(.88,.95,.09,48),new THREE.MeshStandardMaterial({color:'#59432f',roughness:.84}));
  pedestal.position.y=-.035; previewScene.add(pedestal);
  const rim=new THREE.Mesh(new THREE.TorusGeometry(.88,.018,6,48),new THREE.MeshStandardMaterial({color:'#c59b61',metalness:.45,roughness:.54}));
  rim.rotation.x=Math.PI/2; rim.position.y=.012; previewScene.add(rim);
  const actor=createPlayer(actorModel); actor.root.position.set(0,0,0); actor.root.rotation.y=0;
  previewScene.add(actor.root);
  const previewCamera=new THREE.PerspectiveCamera(30,1,.1,40);
  outfitPreview={scene:previewScene,camera:previewCamera,actor};
  const panel=el('wardrobePreview');
  panel.addEventListener('pointerdown',event=>{
    if(event.button!==0) return;
    outfitPreviewDragX=event.clientX; panel.setPointerCapture(event.pointerId);
  });
  panel.addEventListener('pointermove',event=>{
    if(outfitPreviewDragX===undefined) return;
    outfitPreviewYaw+=(event.clientX-outfitPreviewDragX)*.012; outfitPreviewDragX=event.clientX;
  });
  const stopDrag=(event:PointerEvent):void=>{outfitPreviewDragX=undefined;if(panel.hasPointerCapture(event.pointerId))panel.releasePointerCapture(event.pointerId);};
  panel.addEventListener('pointerup',stopDrag); panel.addEventListener('pointercancel',stopDrag);
  panel.addEventListener('wheel',event=>{event.preventDefault();outfitPreviewDistance=THREE.MathUtils.clamp(outfitPreviewDistance+event.deltaY*.003,2.7,5.8);},{passive:false});
  return outfitPreview;
}

function renderOutfitPreview(delta: number): void {
  const preview=outfitPreview, panel=el('wardrobePreview');
  if(!preview || !serviceOpen || el('serviceScreen').classList.contains('hidden') || panel.classList.contains('hidden')) return;
  // The main scene redraws the whole canvas every frame, so the scissored preview
  // must be composited back into its panel on every frame too.
  const previewDelta=Math.min(delta,.05);
  const rect=panel.getBoundingClientRect(), canvas=renderer.domElement.getBoundingClientRect();
  if(rect.width<2||rect.height<2) return;
  const x=rect.left-canvas.left, y=canvas.bottom-rect.bottom;
  preview.camera.aspect=rect.width/rect.height;
  preview.camera.position.set(Math.sin(outfitPreviewYaw)*outfitPreviewDistance,1.02,Math.cos(outfitPreviewYaw)*outfitPreviewDistance);
  preview.camera.lookAt(0,.91,0); preview.camera.updateProjectionMatrix();
  preview.actor.root.visible=true;
  advanceActor(preview.actor,previewDelta,false,false);
  setIdleMotion(preview.actor,world.clockTime,true);
  renderer.setScissorTest(true); renderer.setScissor(x,y,rect.width,rect.height); renderer.setViewport(x,y,rect.width,rect.height);
  renderer.clear(true,true,true); renderer.render(preview.scene,preview.camera);
  renderer.setScissorTest(false);
  const size=renderer.getSize(new THREE.Vector2()); renderer.setViewport(0,0,size.x,size.y); renderer.setScissor(0,0,size.x,size.y);
}

function resetWardrobePreview(): void {
  const panel=el('wardrobePreview');
  panel.classList.add('hidden'); el('serviceScreen').classList.remove('wardrobe-open');
  if(outfitPreview) outfitPreview.actor.root.visible=false;
  outfitPreviewDragX=undefined;
}

function openClothier(): void {
  if (!player) return;
  serviceOpen = true;
  input.keys.clear(); input.mouse.left = false; input.mouse.right = false;
  document.body.classList.remove('aiming'); document.exitPointerLock?.();
  const preview=ensureOutfitPreview();
  const screen=el('serviceScreen'); screen.classList.remove('hidden'); screen.classList.add('wardrobe-open');
  el('wardrobePreview').classList.remove('hidden');
  el('serviceEyebrow').textContent = 'CINDERWASH · CLOTHIER';
  el('serviceTitle').textContent = 'The wardrobe';
  el('serviceDescription').textContent = 'Try on Western outfits before you buy. Drag the preview to inspect every side.';
  const controls=el('serviceControls'), message=el('serviceMessage');
  message.textContent='';
  let selected=wardrobe.equipped;
  if(preview) equipWardrobe(preview.actor,selected);
  const draw=(): void => {
    controls.replaceChildren();
    for (const style of wardrobeStyles) {
      const owned=wardrobe.owned.includes(style.id), equipped=wardrobe.equipped===style.id;
      const button=document.createElement('button');
      button.className='wardrobe-choice';
      button.textContent=`${style.name}\n${equipped ? 'WORN' : owned ? 'OWNED · PREVIEW' : '$'+style.price+' · PREVIEW'}`;
      button.title=style.description;
      button.setAttribute('aria-pressed',String(selected===style.id));
      button.classList.toggle('selected',selected===style.id);
      button.style.borderLeft=`8px solid ${style.bandana}`;
      button.addEventListener('click',()=>{
        selected=style.id;
        if(preview) equipWardrobe(preview.actor,style.id);
        message.textContent=style.description;
        draw();
      });
      controls.appendChild(button);
    }
    const chosen=wardrobeStyles.find(style=>style.id===selected) ?? wardrobeStyles[0]!;
    const owned=wardrobe.owned.includes(chosen.id), equipped=wardrobe.equipped===chosen.id;
    const purchase=document.createElement('button'); purchase.id='wardrobePurchase';
    purchase.textContent=equipped?'Currently wearing this outfit':owned?'Wear '+chosen.name:'Buy & wear · $'+chosen.price;
    purchase.disabled=equipped || (!owned && stats.cash<chosen.price);
    purchase.addEventListener('click',()=>{
        if (!player || wardrobe.equipped===chosen.id) return;
        if (!wardrobe.owned.includes(chosen.id)) {
          if (stats.cash<chosen.price) return;
          stats.cash-=chosen.price; wardrobe.owned.push(chosen.id);
        }
        wardrobe.equipped=chosen.id; equipWardrobe(player,chosen.id);
        if(preview) equipWardrobe(preview.actor,chosen.id);
        message.textContent=chosen.name+' equipped. '+chosen.description; saveGame(); drawHud(); draw();
      });
    controls.appendChild(purchase);
  };
  draw();
}

function openCampLedger(): void {
  serviceOpen = true;
  input.keys.clear(); input.mouse.left = false; input.mouse.right = false;
  document.body.classList.remove('aiming'); document.exitPointerLock?.();
  const screen = el('serviceScreen'), controls = el('serviceControls'), message = el('serviceMessage');
  screen.classList.remove('hidden');
  el('serviceEyebrow').textContent = 'WILLOW CAMP · CAMP LEDGER';
  el('serviceTitle').textContent = 'Keep the fire burning.';
  el('serviceDescription').textContent = 'The camp fund pays for better supplies, a stocked wagon and a good hot meal.';
  message.textContent = '';
  const addButton = (label: string, disabled: boolean, action: () => void): void => {
    const button = document.createElement('button'); button.textContent = label; button.disabled = disabled;
    button.addEventListener('click', () => { action(); drawHud(); saveGame(); render(); }); controls.appendChild(button);
  };
  const report = (text: string): void => { message.textContent = text; };
  const purchase = (price: number, action: () => void, success: string): void => {
    if (stats.cash < price) { report('The camp fund is short. Earn more cash before ordering.'); return; }
    stats.cash -= price; action(); report(success); localStorage.setItem(CAMP_LEDGER_KEY, JSON.stringify(campLedger));
  };
  const render = (): void => {
    controls.replaceChildren();
    const ammoPrice = campLedger.ammo ? 15 : 45;
    addButton(campLedger.ammo ? 'Resupply ammo wagon · $15' : 'Upgrade ammo wagon · $45', stats.cash < ammoPrice, () => {
      purchase(ammoPrice, () => {
        campLedger.ammo = true;
        reserves.forEach((amount, index) => { reserves[index] = Math.min(120, amount + (index === 0 ? 12 : index === 1 ? 16 : 8)); });
      }, 'The ammo wagon has been restocked.');
    });
    const medicalPrice = campLedger.medical ? 12 : 35;
    addButton(campLedger.medical ? 'Order field dressings · $12' : 'Upgrade medical supplies · $35', stats.cash < medicalPrice, () => {
      purchase(medicalPrice, () => {
        const firstUpgrade = !campLedger.medical; campLedger.medical = true;
        inventory.medicalKits = Math.min(12, inventory.medicalKits + (firstUpgrade ? 4 : 2));
      }, 'Fresh dressings are ready at camp.');
    });
    const stewPrice = campLedger.stew ? 8 : 30;
    addButton(campLedger.stew ? 'Serve camp stew · $8' : 'Fund the camp stew pot · $30', stats.cash < stewPrice, () => {
      purchase(stewPrice, () => {
        const firstMeal = !campLedger.stew; campLedger.stew = true;
        stats.health = Math.min(100, stats.health + 35); stats.stamina = Math.min(100, stats.stamina + 35); stats.focus = Math.min(100, stats.focus + 20);
        fortifiedTime = 120; document.body.classList.add('fortified-camp');
        if (firstMeal) report('The stew pot is funded. A bowl is waiting for you.');
      }, 'Hot stew settles in. Your cores are fortified for two minutes.');
    });
  };
  render();
}

function openBlackjack(): void {
  serviceOpen = true;
  input.keys.clear(); input.mouse.left = false; input.mouse.right = false;
  document.body.classList.remove('aiming'); document.exitPointerLock?.();
  const screen = el('serviceScreen'), controls = el('serviceControls'), message = el('serviceMessage');
  screen.classList.remove('hidden'); el('serviceEyebrow').textContent = 'CINDERWASH SALOON';
  el('serviceTitle').textContent = 'Blackjack';
  let playerHand: number[] = [], dealerHand: number[] = [], state: 'playing' | 'win' | 'loss' | 'push' = 'playing';
  const card = (): number => 1 + Math.floor(Math.random() * 13);
  const value = (hand: number[]): number => {
    let sum = hand.reduce((total, rank) => total + (rank > 10 ? 10 : rank === 1 ? 11 : rank), 0);
    let aces = hand.filter(rank => rank === 1).length;
    while (sum > 21 && aces-- > 0) sum -= 10;
    return sum;
  };
  const label = (rank: number): string => rank === 1 ? 'A' : rank === 11 ? 'J' : rank === 12 ? 'Q' : rank === 13 ? 'K' : String(rank);
  const deal = (): void => {
    if (stats.cash < 5) { message.textContent = 'You need $5 to sit in.'; return; }
    stats.cash -= 5; playerHand = [card(), card()]; dealerHand = [card(), card()]; state = 'playing';
    if (value(playerHand) === 21) stand();
    drawHud(); saveGame(); render();
  };
  const settle = (): void => {
    const p = value(playerHand), d = value(dealerHand);
    if (p > 21 || (d <= 21 && d > p)) state = 'loss';
    else if (d > 21 || p > d) { state = 'win'; stats.cash += 10; }
    else { state = 'push'; stats.cash += 5; }
    message.textContent = state === 'win' ? 'You win $5. The dealer pays out.' : state === 'push' ? 'A push. Your stake comes back.' : 'The house takes the hand. Try your luck again.';
    drawHud(); saveGame();
  };
  function stand(): void {
    while (value(dealerHand) < 17) dealerHand.push(card());
    settle(); render();
  }
  const render = (): void => {
    const p = value(playerHand), d = value(dealerHand);
    el('serviceDescription').textContent = `Your hand: ${playerHand.map(label).join(' · ')}  (${p})     Dealer: ${dealerHand.map(label).join(' · ')}  (${d})`;
    controls.replaceChildren();
    const add = (text: string, action: () => void, disabled = false): void => {
      const button = document.createElement('button'); button.textContent = text; button.disabled = disabled;
      button.addEventListener('click', action); controls.appendChild(button);
    };
    if (state === 'playing' && playerHand.length) {
      add('Hit', () => { playerHand.push(card()); if (value(playerHand) > 21) { settle(); render(); } else if (value(playerHand) === 21) stand(); else render(); });
      add('Stand', stand);
    } else add('Deal a hand · $5', deal, stats.cash < 5);
  };
  message.textContent = 'A hand costs $5. Beat the dealer without going over 21.';
  render();
}

function openStory(): void {
  if (!story.current) return;
  serviceOpen = true;
  input.keys.clear(); input.mouse.left = false; input.mouse.right = false;
  document.body.classList.remove('aiming');
  document.exitPointerLock?.();
  el('serviceScreen').classList.remove('hidden');
  el('serviceEyebrow').textContent = story.heading();
  el('serviceTitle').textContent = story.current[0];
  el('serviceDescription').textContent = story.text();
  el('serviceMessage').textContent = story.progress.step && story.options() ? story.recommendation() : '';
  const controls = el('serviceControls');
  controls.replaceChildren();
  const button = (label: string, choice?: StoryChoice): void => {
    const item = document.createElement('button'); item.textContent = label;
    item.addEventListener('click', () => {
      const finishing = story.progress.step === 1;
      const result = story.advance(choice);
      if (finishing) {
        stats.cash += 15;
        stats.honor = THREE.MathUtils.clamp(stats.honor + (choice?.mercy ?? 0) * 8 - (choice?.ambition ?? 0) * 8, -100, 100);
        playScene(story.complete ? 'Epilogue' : 'Chapter complete', result);
        saveGame(); drawHud(); return;
      }
      saveGame(); drawHud();
      playScene(story.current?.[0] ?? 'Chapter begins', `${result} Next stop · ${story.target?.name ?? 'Frontier'}.`);
    });
    controls.appendChild(item);
  };
  const options = story.options();
  if (options) options.forEach(choice => button(choice.label, choice));
  else button(story.progress.step ? story.action() : 'Accept mission');
}

function playScene(title: string, caption: string): void {
  if (!player) return;
  cinematic.play(title, caption, player.root.position, camera);
  serviceOpen = false;
  resetWardrobePreview();
  el('serviceScreen').classList.add('hidden');
  input.keys.clear(); input.mouse.left = false; input.mouse.right = false;
  playerVelocity.set(0, 0, 0);
  if (!input.locked) requestPointerLock();
}

function openFaction(): void {
  serviceOpen = true;
  input.keys.clear(); input.mouse.left = false; input.mouse.right = false;
  document.exitPointerLock?.();
  el('serviceScreen').classList.remove('hidden');
  el('serviceEyebrow').textContent = 'FRONTIER ALLEGIANCE';
  el('serviceTitle').textContent = 'Choose your side';
  const controls = el('serviceControls'), message = el('serviceMessage');
  message.textContent = '';
  const render = (): void => {
    const progress = frontierLife.progress;
    el('serviceDescription').textContent = `Allegiance · ${progress.allegiance}. ` + (progress.bankJob === 1 ? 'Visit the marked bank desk.' : progress.bankJob === 2 ? 'Return to a faction contact.' : 'Choose a side to take on its frontier jobs.');
    controls.replaceChildren();
    const button = (label: string, action: () => void): void => {
      const item = document.createElement('button'); item.textContent = label;
      item.addEventListener('click', action); controls.appendChild(item);
    };
    if (progress.bankJob !== 1 && progress.bankJob !== 2) {
      const join = (side: Allegiance): void => {
        frontierLife.choose(side); saveGame();
        playScene(side === 'law' ? 'The Law' : 'The Outlaws', side === 'law' ? 'The sheriff accepts your pledge. The county is counting on you.' : 'The crew welcomes you. Your name is on the frontier now.');
      };
      if (progress.allegiance !== 'law') button('Join the law', () => join('law'));
      if (progress.allegiance !== 'outlaw') button('Join the outlaws', () => join('outlaw'));
    }
    if (progress.allegiance !== 'neutral' && progress.bankJob === 0) button(progress.allegiance === 'law' ? 'Inspect the bank' : 'Take the bank job', () => {
      frontierLife.startBankJob(); saveGame();
      playScene('Cinderwash Bank', progress.allegiance === 'law' ? 'Check the marked bank register and report back.' : 'The crew has a bank job. Collect the marked payroll and return to your contact.');
    });
    if (progress.bankJob === 2) button('Report to your contact', () => {
      if (!frontierLife.finishBankJob()) return;
      stats.cash += 70; stats.honor = THREE.MathUtils.clamp(stats.honor + (progress.allegiance === 'law' ? 10 : -10), -100, 100);
      if (progress.allegiance === 'outlaw') stats.wanted = Math.min(3, stats.wanted + 1);
      saveGame(); drawHud(); playScene('Bank job complete', 'Your contact settles the job. Reward received.');
    });
    if (progress.bankJob === 3) button('Job complete', () => { message.textContent = 'Your bank assignment is complete.'; });
  };
  render();
}

function openService(kind: 'bank' | 'hotel', room: number): void {
  serviceOpen = true;
  input.keys.clear(); input.mouse.left = false; input.mouse.right = false;
  document.body.classList.remove('aiming');
  document.exitPointerLock?.();
  const screen = el('serviceScreen'), controls = el('serviceControls'), message = el('serviceMessage');
  screen.classList.remove('hidden');
  el('serviceEyebrow').textContent = 'CINDERWASH';
  message.textContent = '';
  const render = (): void => {
    controls.replaceChildren();
    const p = county.progress;
    const button = (label: string, action: string, targetRoom = room): void => {
      const item = document.createElement('button'); item.textContent = label;
      item.addEventListener('click', () => {
        if (action === 'rest') { startBedRest(targetRoom); return; }
        const amount = Number((document.getElementById('bankAmount') as HTMLInputElement | null)?.value ?? 5);
        const result = county.service(action, stats.cash, targetRoom, amount);
        applyCountyResult(result); message.textContent = result.message; saveGame(); drawHud(); render();
      });
      controls.appendChild(item);
    };
    if (kind === 'bank') {
      el('serviceTitle').textContent = 'Cinderwash Bank';
      el('serviceDescription').textContent = 'Your safe balance is $' + p.deposits + '. Treasury funds are ' + (p.bank === 1 || p.bank === 2 ? 'short by $120.' : 'secured in the vault.') + ' Faction contacts are by the sheriff’s office and at Willow Camp.';
      const amount = document.createElement('input');
      amount.id = 'bankAmount'; amount.type = 'number'; amount.min = '1'; amount.max = '99999'; amount.step = '1'; amount.value = '5';
      amount.setAttribute('aria-label', 'Whole dollars to deposit or withdraw'); controls.appendChild(amount);
      button('Deposit', 'deposit'); button('Withdraw', 'withdraw');
      button(p.bank === 0 ? 'Report missing funds' : p.bank === 2 ? 'Return recovered funds' : p.bank === 1 ? 'Review recovery job' : 'Review completed recovery', 'bankMission');
    } else if (room < 0) {
      el('serviceTitle').textContent = 'Cinderwash Hotel';
      el('serviceDescription').textContent = 'Guest rooms are upstairs. Rent a room here or at its bedside.';
      for (let i = 0; i < 3; i++) button((p.room === i ? 'Room ' + (i + 1) + ' · rented' : 'Rent room ' + (i + 1) + ' · $8'), 'rent', i);
    } else {
      el('serviceTitle').textContent = 'Guest room ' + (room + 1);
      el('serviceDescription').textContent = p.room === room ? 'Your stay has ' + Math.ceil(p.roomSeconds / 60) + ' minutes remaining.' : 'This room is available to rent.';
      if (p.room !== room) button('Rent room · $8', 'rent');
      else {
        button('Sleep in bed · 6 hours', 'rest');
        if (p.order === 0) button('Order room service · $3', 'order');
        else if (p.order === 1) el('serviceDescription').textContent += ' Meal arriving in ' + Math.ceil(p.orderSeconds) + 's.';
        else button('Collect delivered meal', 'meal');
      }
    }
  };
  render();
}

function startBedRest(room: number): void {
  if (!player || county.progress.room !== room || county.progress.roomSeconds <= 0 || mounted || railway.aboard || county.riding) return;
  serviceOpen = false;
  el('serviceScreen').classList.add('hidden');
  input.keys.clear(); input.mouse.left = false; input.mouse.right = false;
  playerVelocity.set(0, 0, 0);
  setIdleMotion(player, world.clockTime, false);
  campResting = false;
  bedRest.startRest(player, county.hotelBed(room));
  resetWardrobePreview();
  if (!input.locked) requestPointerLock();
}

function startCampRest(): void {
  if (!player || mounted || bedRest.active || cinematic.active || railway.aboard || railway.seated || county.riding) return;
  input.keys.clear(); input.mouse.left = false; input.mouse.right = false;
  playerVelocity.set(0, 0, 0);
  setIdleMotion(player, world.clockTime, false);

  let nearestTent: typeof WILLOW_CAMP_TENTS[number] = WILLOW_CAMP_TENTS[0]!;
  let nearestDistance = Infinity;
  for (const tent of WILLOW_CAMP_TENTS) {
    const x = WILLOW_CAMP.x + tent.offsetX, z = WILLOW_CAMP.z + tent.offsetZ;
    const distance = Math.hypot(player.root.position.x - x, player.root.position.z - z);
    if (distance < nearestDistance) { nearestDistance = distance; nearestTent = tent; }
  }
  const x = WILLOW_CAMP.x + nearestTent.offsetX;
  const z = WILLOW_CAMP.z + nearestTent.offsetZ;
  const floor = world.terrainHeight(x, z);
  const halfLength = 2.25 * nearestTent.scale;
  const entry = new THREE.Vector3(x, floor, z - halfLength + 0.55 * nearestTent.scale);
  const bed = new THREE.Vector3(x, floor + 0.025, z);
  const exit = new THREE.Vector3(x, floor, z - halfLength - 1.1 * nearestTent.scale);
  campResting = true;
  document.body.classList.add('camp-resting');
  bedRest.startCampRest(player, entry, bed, exit);
  resetWardrobePreview();
  if (!input.locked) requestPointerLock();
}

function closeService(): void {
  serviceOpen = false;
  resetWardrobePreview();
  el('serviceScreen').classList.add('hidden');
  el('inventoryScreen').classList.add('hidden');
  input.keys.clear(); input.mouse.left = false;
  requestPointerLock();
}

el('serviceClose').addEventListener('click', closeService);
el('inventoryClose').addEventListener('click', closeService);

function resolveWorldPosition(startX: number, startZ: number, nextX: number, nextZ: number, radius: number, elevation = 0, result = new THREE.Vector2()): THREE.Vector2 {
  return groundCollision.resolve(startX, startZ, nextX, nextZ, radius, elevation, result).clampScalar(-WORLD_LIMIT, WORLD_LIMIT);
}

function townFloor(x: number, z: number, y: number, tolerance = 1.1): number | undefined {
  let closest: number | undefined;
  for (const surface of settlement.surfaces) {
    if (x < surface.minX || x > surface.maxX || z < surface.minZ || z > surface.maxZ) continue;
    const height = surface.height(x, z);
    if (Math.abs(height - y) < tolerance && (closest === undefined || Math.abs(height - y) < Math.abs(closest - y))) closest = height;
  }
  return closest;
}

// Resolve all walkable surfaces together so stairs can connect to landings
// belonging to a different part of the world.
function walkFloor(x: number, z: number, y: number, tolerance = 1.35): number | undefined {
  return railway.floorAt(x, z, y, tolerance) ?? stationBoats.floorAt(x, z, y) ?? county.floorAt(x, z, y, tolerance) ?? townFloor(x, z, y, tolerance);
}

function canLeaveWalkFloor(from: number | undefined, x: number, z: number, y: number): boolean {
  if (from === undefined) return true;
  return walkFloor(x, z, y) !== undefined || y - world.terrainHeight(x, z) <= 1.35;
}

function clearCameraPath(start: THREE.Vector3, desired: THREE.Vector3): { position: THREE.Vector3; blocked: boolean } {
  const path = cameraPathVector.copy(desired).sub(start);
  const distance = path.length();
  if (distance < 0.001) {
    cameraPathPosition.copy(desired);
    cameraPathResult.blocked = false;
    return cameraPathResult;
  }
  path.multiplyScalar(1 / distance);
  const minX = Math.min(start.x, desired.x) - 0.12, maxX = Math.max(start.x, desired.x) + 0.12;
  const minY = Math.min(start.y, desired.y) - 0.12, maxY = Math.max(start.y, desired.y) + 0.12;
  const minZ = Math.min(start.z, desired.z) - 0.12, maxZ = Math.max(start.z, desired.z) + 0.12;
  cameraWallCandidates.length = 0;
  for (const wall of buildingColliders) {
    if (wall.enabled === false) continue;
    if (wall.maxX < minX || wall.minX > maxX || wall.maxZ < minZ || wall.minZ > maxZ) continue;
    if (wall.minY !== undefined && wall.minY > maxY || wall.maxY !== undefined && wall.maxY < minY) continue;
    cameraWallCandidates.push(wall);
  }
  const steps = Math.max(1, Math.ceil(distance / 0.48));
  for (let i = 1; i <= steps; i++) {
    const travel = distance * i / steps;
    const point = cameraPathPoint.copy(start).addScaledVector(path, travel);
    let inWall = false;
    for (const wall of cameraWallCandidates) {
      if ((wall.minY === undefined || point.y >= wall.minY) && (wall.maxY === undefined || point.y <= wall.maxY)
        && point.x >= wall.minX - 0.12 && point.x <= wall.maxX + 0.12
        && point.z >= wall.minZ - 0.12 && point.z <= wall.maxZ + 0.12) {
        inWall = true;
        break;
      }
    }
    const underTerrain = point.y < world.terrainHeight(point.x, point.z) + 0.42;
    if (inWall || underTerrain) {
      cameraPathPosition.copy(start).addScaledVector(path, Math.max(0.22, travel - 0.38));
      cameraPathResult.blocked = true;
      return cameraPathResult;
    }
  }
  cameraPathPosition.copy(desired);
  cameraPathResult.blocked = false;
  return cameraPathResult;
}

function addRoomBox(group: THREE.Group, material: THREE.Material, width: number, height: number, depth: number, x: number, y: number, z: number): void {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  group.add(mesh);
}

function buildImportedInteriors(buildings: ImportedBuildingPlacement[]): void {
  const forward = new THREE.Vector3();
  const halfSize = new THREE.Vector3();
  for (const building of buildings) {
    building.root.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(building.root);
    const size = bounds.getSize(new THREE.Vector3());
    halfSize.copy(size).multiplyScalar(0.5);
    // Every imported building gets a closed collision shell and an E-operated
    // entrance. Composite town assets pass their separate building groups so
    // each façade receives its own entrance instead of one town-sized wall.
    if (size.x < 2.5 || size.z < 2.5 || size.y < 2.5) continue;
    forward.set(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), building.heading);
    const frontExtent = Math.abs(forward.x) * halfSize.x + Math.abs(forward.z) * halfSize.z;
    const halfWidth = Math.abs(Math.cos(building.heading)) * halfSize.x + Math.abs(Math.sin(building.heading)) * halfSize.z;
    const wallHeight = Math.max(3.5, size.y + 0.35);
    const centerPoint = bounds.getCenter(new THREE.Vector3());
    const centerX = centerPoint.x, centerZ = centerPoint.z, floorY = bounds.min.y;
    const addWallCollider = (minX: number, maxX: number, minZ: number, maxZ: number): void => addBuildingCollider({
      minX, maxX, minZ, maxZ, minY: floorY - 0.1, maxY: floorY + wallHeight,
    });
    // Coarse facade and side walls stop the player from walking through the
    // imported shell. Leave a front doorway so E can switch to its interior.
    const gap = 0.95, thickness = 0.32;
    if (Math.abs(forward.z) >= Math.abs(forward.x)) {
      addWallCollider(centerX - halfWidth, centerX - gap, centerZ + forward.z * frontExtent - thickness, centerZ + forward.z * frontExtent + thickness);
      addWallCollider(centerX + gap, centerX + halfWidth, centerZ + forward.z * frontExtent - thickness, centerZ + forward.z * frontExtent + thickness);
      addWallCollider(centerX - halfWidth, centerX + halfWidth, centerZ - forward.z * frontExtent - thickness, centerZ - forward.z * frontExtent + thickness);
      addWallCollider(centerX - halfWidth - thickness, centerX - halfWidth + thickness, centerZ - frontExtent, centerZ + frontExtent);
      addWallCollider(centerX + halfWidth - thickness, centerX + halfWidth + thickness, centerZ - frontExtent, centerZ + frontExtent);
    } else {
      addWallCollider(centerX + forward.x * frontExtent - thickness, centerX + forward.x * frontExtent + thickness, centerZ - halfWidth, centerZ - gap);
      addWallCollider(centerX + forward.x * frontExtent - thickness, centerX + forward.x * frontExtent + thickness, centerZ + gap, centerZ + halfWidth);
      addWallCollider(centerX - forward.x * frontExtent - thickness, centerX - forward.x * frontExtent + thickness, centerZ - halfWidth, centerZ + halfWidth);
      addWallCollider(centerX - frontExtent, centerX + frontExtent, centerZ - halfWidth - thickness, centerZ - halfWidth + thickness);
      addWallCollider(centerX - frontExtent, centerX + frontExtent, centerZ + halfWidth - thickness, centerZ + halfWidth + thickness);
    }
    // Add an actual hinged, solid door in the opening. Pressing E swings it
    // inward and removes its collider; only the open doorway can be entered.
    const doorWidth = Math.min(1.9, gap * 2);
    const doorDepth = 0.34;
    const doorFrontX = centerX + forward.x * frontExtent;
    const doorFrontZ = centerZ + forward.z * frontExtent;
    const doorCollider: GroundCollider = Math.abs(forward.z) >= Math.abs(forward.x)
      ? { minX: centerX - doorWidth / 2, maxX: centerX + doorWidth / 2, minZ: doorFrontZ - doorDepth / 2, maxZ: doorFrontZ + doorDepth / 2, minY: floorY, maxY: floorY + 2.92, enabled: true }
      : { minX: doorFrontX - doorDepth / 2, maxX: doorFrontX + doorDepth / 2, minZ: centerZ - doorWidth / 2, maxZ: centerZ + doorWidth / 2, minY: floorY, maxY: floorY + 2.92, enabled: true };
    addBuildingCollider(doorCollider);
    const doorPivot = new THREE.Group();
    doorPivot.name = `${building.name} hinged front door`;
    const doorRight = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), building.heading);
    const hingeWorld = new THREE.Vector3(centerX, floorY, centerZ)
      .addScaledVector(forward, frontExtent + 0.08)
      .addScaledVector(doorRight, -doorWidth / 2);
    doorPivot.position.copy(building.placementRoot.worldToLocal(hingeWorld));
    const doorWood = new THREE.MeshStandardMaterial({ color: '#704b2f', roughness: 0.91 });
    const doorTrim = new THREE.MeshStandardMaterial({ color: '#3d2b20', roughness: 0.9 });
    const doorIron = new THREE.MeshStandardMaterial({ color: '#494039', roughness: 0.68, metalness: 0.48 });
    const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(doorWidth, 2.82, 0.13), doorWood);
    doorLeaf.position.set(doorWidth / 2, 1.41, 0);
    doorLeaf.castShadow = false;
    doorLeaf.receiveShadow = false;
    doorPivot.add(doorLeaf);
    for (let plank = 1; plank < 5; plank++) {
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.024, 2.72, 0.018), doorTrim);
      seam.position.set(doorWidth * plank / 5, 1.41, 0.075);
      doorPivot.add(seam);
    }
    for (const y of [0.2, 2.61]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(doorWidth - 0.12, 0.11, 0.035), doorTrim);
      brace.position.set(doorWidth / 2, y, 0.082);
      doorPivot.add(brace);
    }
    const latch = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), doorIron);
    latch.position.set(doorWidth - 0.2, 1.36, 0.11);
    doorPivot.add(latch);
    building.placementRoot.add(doorPivot);
    const outside = new THREE.Vector3(centerX, floorY, centerZ).addScaledVector(forward, frontExtent + 1.5);
    outside.y = world.terrainHeight(outside.x, outside.z);
    const center = new THREE.Vector3(centerX, floorY, centerZ);

    const room = new THREE.Group();
    room.name = `${building.name} interior`;
    room.position.copy(center);
    room.rotation.y = building.heading;
    const wall = new THREE.MeshStandardMaterial({ color: '#92724f', roughness: 0.96, side: THREE.DoubleSide });
    const trim = new THREE.MeshStandardMaterial({ color: '#4b3020', roughness: 0.9, side: THREE.DoubleSide });
    const floor = new THREE.MeshStandardMaterial({ color: '#6f4c30', roughness: 0.95, side: THREE.DoubleSide });
    const glass = new THREE.MeshStandardMaterial({ color: '#8babb0', roughness: 0.32, metalness: 0.04, emissive: '#394c50', emissiveIntensity: 0.16, side: THREE.DoubleSide });
    const brass = new THREE.MeshStandardMaterial({ color: '#b88b4d', metalness: 0.48, roughness: 0.46, emissive: '#7a4e20', emissiveIntensity: 0.35 });
    addRoomBox(room, floor, 7.6, 0.18, 8, 0, 0.02, 0);
    addRoomBox(room, wall, 0.18, 3.15, 8, -3.8, 1.68, 0);
    addRoomBox(room, wall, 0.18, 3.15, 8, 3.8, 1.68, 0);
    addRoomBox(room, wall, 7.6, 3.15, 0.18, 0, 1.68, -4);
    // Leave a clear front doorway, with side posts, a lintel, and a door slab
    // that is already swung open into the room.
    addRoomBox(room, wall, 2.55, 3.15, 0.18, -2.52, 1.68, 4);
    addRoomBox(room, wall, 2.55, 3.15, 0.18, 2.52, 1.68, 4);
    addRoomBox(room, wall, 2.55, 0.42, 0.18, 0, 3.05, 4);
    addRoomBox(room, trim, 0.16, 3.05, 0.2, -1.22, 1.64, 3.92);
    addRoomBox(room, trim, 0.16, 3.05, 0.2, 1.22, 1.64, 3.92);
    addRoomBox(room, trim, 2.55, 0.16, 0.2, 0, 3.16, 3.92);
    addRoomBox(room, floor, 7.6, 0.16, 8, 0, 3.3, 0); // ceiling: closes the blue sky view
    addRoomBox(room, trim, 7.6, 0.16, 0.2, 0, 2.9, -3.78);
    addRoomBox(room, trim, 7.6, 0.16, 0.2, 0, 2.9, 3.78);

    // A counter, two tables, benches, and barrels give the uploaded shells a
    // usable interior instead of exposing a blank skybox behind the walls.
    addRoomBox(room, trim, 4.2, 1.15, 0.72, 0, 0.74, -2.45);
    addRoomBox(room, floor, 4.4, 0.11, 0.9, 0, 1.36, -2.45);
    addRoomBox(room, trim, 1.7, 0.74, 1.1, -1.8, 0.48, 0.1);
    addRoomBox(room, floor, 1.9, 0.12, 1.3, -1.8, 0.9, 0.1);
    addRoomBox(room, trim, 1.7, 0.74, 1.1, 1.8, 0.48, 0.1);
    addRoomBox(room, floor, 1.9, 0.12, 1.3, 1.8, 0.9, 0.1);
    for (const x of [-2.8, 2.8]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.9, 12), trim);
      barrel.position.set(x, 0.55, -0.75);
      room.add(barrel);
    }
    for (const x of [-2.05, 2.05]) {
      addRoomBox(room, glass, 1.05, 0.9, 0.08, x, 2, -3.88);
      addRoomBox(room, trim, 1.15, 0.1, 0.14, x, 2.5, -3.82);
      addRoomBox(room, trim, 0.1, 1, 0.14, x, 2, -3.82);
    }
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), brass);
    lantern.position.set(0, 2.95, 0);
    room.add(lantern);
    room.visible = false;
    scene.add(room);

    const c = Math.abs(Math.cos(building.heading)), s = Math.abs(Math.sin(building.heading));
    const halfX = c * 3.8 + s * 4;
    const halfZ = s * 3.8 + c * 4;
    const exitDoor = center.clone().addScaledVector(forward, 3.3);
    exitDoor.y += 1.5;
    importedInteriors.push({
      name: building.name,
      exterior: building.root,
      room,
      bounds: { minX: center.x - halfX, maxX: center.x + halfX, minZ: center.z - halfZ, maxZ: center.z + halfZ, door: exitDoor },
      outside,
      inside: center.clone().addScaledVector(forward, -0.8),
      heading: building.heading,
      doorPivot,
      doorCollider,
      doorOpen: false,
    });
  }
}

function enterImportedInterior(index: number): void {
  const interior = importedInteriors[index];
  if (!interior || !player || !interior.doorOpen) return;
  activeImportedInterior = interior;
  interior.exterior.visible = false;
  interior.doorPivot.visible = false;
  interior.room.visible = true;
  playerVelocity.set(0, 0, 0);
  player.root.position.set(interior.inside.x, interior.inside.y + 0.08, interior.inside.z);
  player.root.rotation.y = interior.heading;
  input.cameraYaw = interior.heading + Math.PI;
  input.keys.clear();
}

function exitImportedInterior(): void {
  if (!activeImportedInterior || !player) return;
  const interior = activeImportedInterior;
  interior.exterior.visible = true;
  interior.doorPivot.visible = true;
  interior.room.visible = false;
  activeImportedInterior = undefined;
  playerVelocity.set(0, 0, 0);
  player.root.position.set(interior.outside.x, world.terrainHeight(interior.outside.x, interior.outside.z) + 0.08, interior.outside.z);
  player.root.rotation.y = interior.heading;
  input.cameraYaw = interior.heading + Math.PI;
  input.keys.clear();
}

function getPlayerInterior(): BuildingInterior | undefined {
  if (activeImportedInterior) return activeImportedInterior.bounds;
  if (!player) return undefined;
  const { x, z } = player.root.position;
  let room: BuildingInterior | undefined;
  for (const item of buildingInteriors) {
    if (x > item.minX && x < item.maxX && z > item.minZ && z < item.maxZ) { room = item; break; }
  }
  if (room === buildingInteriors[0] && player.root.position.y > 6) return upperHotelInterior;
  return room;
}

function saveGame(): void {
  const data: SaveData = { stats, clips, reserves, inventory, wardrobe, stable, deadSeeds: [...deadSeeds], sideContractProgress, rail: railway.progress, county: county.progress, story: story.progress, worldTime: world.clockTime, frontier: frontierLife.progress, wildlife: wildlife.progress, garden: garden.progress, testFundsGranted };
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch { /* Saving is optional when storage is disabled. */ }
}

function updateObjective(): void {
  const title = elements.objective.querySelector('strong');
  const eyebrow = elements.objective.querySelector('small');
  if (!title) return;
  const chapter = document.querySelector('.chapter');
  if (chapter) chapter.textContent = story.heading().toUpperCase();
  if (trackedRoute === 'work') title.textContent = `${stable.job === null ? 'Stable work' : civilianJobs[stable.job]!.name} · ${currentGuideTarget()?.name ?? ''}`;
  else if (trackedRoute !== 'story') title.textContent = `${({ cable: 'Ridge Cableway Inspection', mine: 'Coal Haul' })[trackedRoute]} · ${currentGuideTarget()?.name ?? ''}`;
  else if (!story.complete) title.textContent = story.objective();
  else if (practiceActive) title.textContent = `Target practice · ${practiceHits}/3 hits`;
  else if (stats.bountyPaid) {
    const active = sideContractProgress.findIndex((status) => status === 1 || status === 2);
    if (active >= 0) title.textContent = sideContractProgress[active] === 1 ? sideContracts[active]!.description : 'Return to the bounty board';
    else if (sideContractProgress.every((status) => status === 3)) title.textContent = 'County notices complete · ride on';
    else title.textContent = 'Visit the bounty board for work';
  } else if (!stats.bountyAccepted) title.textContent = 'Find the bounty board';
  else if (enemies.filter((enemy) => enemy.bounty && enemy.dead).length >= 3) title.textContent = 'Return to Sheriff Bell';
  else title.textContent = 'Track the Red Wash gang';
  if (eyebrow) eyebrow.textContent = trackedRoute !== 'story' ? 'TRACKED COUNTY MISSION' : !story.complete ? 'BLOOD ON THE FRONTIER' : practiceActive ? 'ACTIVITY' : stats.bountyPaid ? 'COUNTY NOTICE' : 'YOUR NEXT MOVE';
  if (player) {
    const target = currentGuideTarget();
    storyGuide.classList.toggle('hidden', !target);
    const color = routeColors[trackedRoute];
    elements.objective.style.setProperty('--waypoint-color',color);
    regionalWaypoint.classList.toggle('hidden', !target);
    if (target) {
      placeWorldMapMarker(regionalWaypoint, target.position.x, target.position.z);
      regionalWaypoint.style.setProperty('--waypoint-color',color);
    }
    for (const waypoint of storyWaypoints) {
      const localPlayer = Math.abs(player.root.position.x)<=WORLD_LIMIT && Math.abs(player.root.position.z)<=WORLD_LIMIT;
      waypoint.classList.toggle('hidden', !target || !localPlayer);
      if (target && localPlayer) {
        const extent=Math.max(Math.abs(target.position.x),Math.abs(target.position.z),WORLD_LIMIT);
        const scale=WORLD_LIMIT/extent;
        waypoint.style.left = `${50 + target.position.x*scale / WORLD_LIMIT * 45}%`;
        waypoint.style.top = `${50 + target.position.z*scale / WORLD_LIMIT * 45}%`;
        waypoint.textContent=extent>WORLD_LIMIT ? '➤' : '✦';
        waypoint.classList.toggle('edge-waypoint',extent>WORLD_LIMIT);
        waypoint.style.setProperty('--waypoint-color',color);
      }
    }
    for (const line of routeLines) {
      const visible=target && Math.abs(player.root.position.x)<=WORLD_LIMIT && Math.abs(player.root.position.z)<=WORLD_LIMIT;
      line.parentElement?.classList.toggle('hidden',!visible);
      if (!visible || !target) continue;
      const extent=Math.max(Math.abs(target.position.x),Math.abs(target.position.z),WORLD_LIMIT), scale=WORLD_LIMIT/extent;
      line.setAttribute('x1',String(50+player.root.position.x/WORLD_LIMIT*45)); line.setAttribute('y1',String(50+player.root.position.z/WORLD_LIMIT*45));
      line.setAttribute('x2',String(50+target.position.x*scale/WORLD_LIMIT*45)); line.setAttribute('y2',String(50+target.position.z*scale/WORLD_LIMIT*45));
      line.parentElement?.style.setProperty('--waypoint-color',color);
    }
    if (target) {
      const dx = target.position.x - player.root.position.x, dz = target.position.z - player.root.position.z;
      const distance = Math.hypot(dx, dz);
      const forward = -Math.sin(input.cameraYaw) * dx - Math.cos(input.cameraYaw) * dz;
      const right = Math.cos(input.cameraYaw) * dx - Math.sin(input.cameraYaw) * dz;
      const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
      const direction = arrows[(Math.round(Math.atan2(right, forward) / (Math.PI / 4)) + 8) % 8];
      storyGuide.textContent = distance < 3 ? 'E · Interact to continue' : `${direction} ${Math.round(distance)} m · ${target.name} · M map`;
    }
  }
}

function updateJournal(): void {
  const list = document.getElementById('missionList');
  if (!list) return;
  const nextContract = sideContractProgress.findIndex((status) => status !== 3);
  const bountyStatus = stats.bountyPaid ? 'COMPLETE · $85' : stats.bountyAccepted ? 'IN PROGRESS' : 'AVAILABLE AT THE BOARD';
  const entries = [`<li><b>${bountyStatus}</b><span>Red Wash Gang · Sheriff Bell</span></li>`];
  const faction = frontierLife.progress;
  entries.push(`<li><b>${faction.allegiance.toUpperCase()}</b><span>Faction contacts · Sheriff’s office or Willow Camp</span></li>`);
  entries.push(`<li><b>${faction.bankJob === 3 ? 'COMPLETE' : faction.bankJob === 2 ? 'REPORT TO CONTACT' : faction.bankJob === 1 ? 'VISIT MARKED BANK DESK' : 'AVAILABLE FROM FACTION CONTACT'}</b><span>Cinderwash Bank assignment</span></li>`);
  county.journal().forEach((job) => entries.push('<li><b>' + job.status + '</b><span>' + job.title + '</span></li>'));
  const rail = railway.progress;
  entries.push('<li><b>' + (rail.heist === 2 ? 'COMPLETE · $90' : rail.heist === 1 ? 'IN PROGRESS · ' + ((rail.cargo & 1 ? 1 : 0) + (rail.cargo & 2 ? 1 : 0)) + '/2' : 'AT STATION FREIGHT DESK') + '</b><span>County Freight · Collect gold and silver</span></li>');
  entries.push('<li><b>' + (rail.rescue === 2 ? 'COMPLETE · $55' : rail.rescue === 1 ? 'IN PROGRESS · ' + ((rail.assisted & 1 ? 1 : 0) + (rail.assisted & 2 ? 1 : 0) + (rail.assisted & 4 ? 1 : 0)) + '/3' : 'AT STATION PASSENGER AID') + '</b><span>Passenger Rescue · Cinderwash Junction</span></li>');
  sideContracts.forEach((contract, index) => {
    const status = sideContractProgress[index]!;
    const label = status === 3 ? `COMPLETE · $${contract.reward}` : status === 2 ? 'READY TO TURN IN' : status === 1 ? 'IN PROGRESS' : index === nextContract ? 'AVAILABLE AT THE BOARD' : 'LOCKED';
    entries.push(`<li><b>${label}</b><span>${contract.title} · ${contract.description}</span></li>`);
  });
  const content = entries.join('');
  if (content !== journalContent) {
    list.innerHTML = content;
    journalContent = content;
  }
  const campaign = document.getElementById('campaignList');
  if (campaign && campaign.dataset.progress !== JSON.stringify(story.progress)) {
    campaign.dataset.progress = JSON.stringify(story.progress);
    campaign.replaceChildren(...story.journal().map(job => {
      const li = document.createElement('li'), status = document.createElement('b'), title = document.createElement('span');
      status.textContent = job.status; title.textContent = job.title; li.append(status, title); return li;
    }));
  }
}

function drawHud(): void {
  const railStatus = document.getElementById('railStatus');
  const railTimetable = document.querySelector<HTMLElement>('.rail-timetable');
  if (railStatus) railStatus.textContent = 'Frontier roads open';
  if (railTimetable) railTimetable.classList.add('hidden');
  elements.healthFill.style.width = `${THREE.MathUtils.clamp(stats.health, 0, 100)}%`;
  elements.staminaFill.style.width = `${THREE.MathUtils.clamp(stats.stamina, 0, 100)}%`;
  elements.focusFill.style.width = `${THREE.MathUtils.clamp(stats.focus, 0, 100)}%`;
  elements.money.textContent = `$ ${stats.cash.toFixed(2)}`;
  const weapon = WEAPONS[stats.weapon]!;
  elements.ammo.textContent = `◆  ${clips[stats.weapon]} / ${reserves[stats.weapon]}   ·   ${weapon.name}`;
  for (let index = 0; index < WEAPONS.length; index++) {
    const slot = document.getElementById(`slotAmmo${index}`);
    if (slot) slot.textContent = `${clips[index]} / ${reserves[index]}`;
  }
  document.getElementById('slotMedical')!.textContent = String(inventory.medicalKits);
  document.getElementById('slotFood')!.textContent = String(inventory.provisions);
  document.getElementById('slotTonic')!.textContent = String(inventory.tonics);
  document.querySelectorAll<HTMLButtonElement>('.weapon-slot').forEach((slot) => {
    slot.classList.toggle('selected', Number(slot.dataset.weapon) === stats.weapon);
  });
  document.querySelectorAll<HTMLButtonElement>('.wheel-choice').forEach((slot) => {
    const weaponSlot = Number(slot.dataset.wheelWeapon);
    slot.classList.toggle('selected', weaponSlot === stats.weapon);
    const ammo = slot.querySelector('small');
    if (ammo) ammo.textContent = `${clips[weaponSlot]} / ${reserves[weaponSlot]}`;
  });
  elements.wanted.classList.toggle('hidden', stats.wanted === 0);
  elements.wanted.innerHTML = `WANTED <span>${'★ '.repeat(stats.wanted).trim()}</span>`;
  updateObjective();
  updateJournal();
  if (player) {
    placeWorldMapMarker(regionalPlayer, player.root.position.x, player.root.position.z);
    const local = Math.abs(player.root.position.x) <= WORLD_LIMIT && Math.abs(player.root.position.z) <= WORLD_LIMIT;
    elements.bigMapPlayer.style.display = local ? '' : 'none';
    const region = REGIONS.reduce((best, candidate) => {
      const distance = (candidate: typeof best) => Math.hypot((candidate.x - player!.root.position.x) / 1.15, candidate.z - player!.root.position.z);
      return distance(candidate) < distance(best) ? candidate : best;
    }, REGIONS[0]!);
    const mapCenterX = local ? 0 : region.x;
    const mapCenterZ = local ? 0 : region.z;
    const mapScale = local ? WORLD_LIMIT / 45 : 4.4;
    const miniMap = el('map');
    miniMap.classList.toggle('regional-view', !local);
    const inPineCreek = Math.hypot(player.root.position.x - PINECREEK_TOWN.x, player.root.position.z - PINECREEK_TOWN.z) < 85;
    el('mapTitle').textContent = inPineCreek ? 'PINE CREEK' : local ? 'CINDERWASH FRONTIER' : region.name.toUpperCase();
    elements.mapPlayer.style.display = '';
    const x = THREE.MathUtils.clamp(50 + (player.root.position.x - mapCenterX) / mapScale, 5, 95);
    const y = THREE.MathUtils.clamp(50 + (player.root.position.z - mapCenterZ) / mapScale, 5, 95);
    elements.mapPlayer.style.left = `${x}%`;
    elements.mapPlayer.style.top = `${y}%`;
    elements.bigMapPlayer.style.left = `${THREE.MathUtils.clamp(50 + player.root.position.x / WORLD_LIMIT * 45, 3, 97)}%`;
    elements.bigMapPlayer.style.top = `${THREE.MathUtils.clamp(50 + player.root.position.z / WORLD_LIMIT * 45, 3, 97)}%`;
    const heading = Math.PI - player.root.rotation.y;
    elements.mapPlayer.style.setProperty('--heading', `${heading}rad`);
    elements.bigMapPlayer.style.setProperty('--heading', `${heading}rad`);
  }
}

function createMarker(position: THREE.Vector3, color: string, name: string): THREE.Group {
  const group = new THREE.Group();
  group.position.copy(position);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.7, 6), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.46 }));
  shaft.position.y = 1.65;
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.62, 4), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  head.position.y = 3.25;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.045, 6, 26), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.1;
  group.add(shaft, head, ring);
  group.userData.label = name;
  scene.add(group);
  return group;
}

const bountyMarker = createMarker(world.canyonPosition.clone().add(new THREE.Vector3(0, 0.1, 0)), '#f18a72', 'Red Wash Canyon');
const stableMarker=createMarker(stablePosition,'#6cdbb0','Cinderwash Stables');
stableMarker.scale.setScalar(.72);
const ranchMarker=createMarker(new THREE.Vector3(ranchLocation.x,world.terrainHeight(ranchLocation.x,ranchLocation.z),ranchLocation.z),'#6cdbb0','Willow Ranch');
ranchMarker.scale.setScalar(.72);
bountyMarker.visible = false;
const boardMarker = createMarker(world.boardPosition, '#f18a72', 'Bounty Board');
boardMarker.scale.setScalar(0.72);
const storyMarker = createMarker(new THREE.Vector3(), routeColors.story, 'Tracked mission');
storyMarker.scale.setScalar(0.72);
let markerRoute: keyof typeof routeColors = 'story';

function updateStoryWorld(): void {
  const target = story.target;
  const guide = currentGuideTarget();
  storyMarker.visible = Boolean(guide);
  if (markerRoute !== trackedRoute) {
    markerRoute = trackedRoute;
    storyMarker.traverse(object => {
      if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshBasicMaterial) object.material.color.set(routeColors[markerRoute]);
    });
    for (const waypoint of storyWaypoints) waypoint.style.setProperty('--waypoint-color', routeColors[markerRoute]);
  }
  if (guide) storyMarker.position.copy(guide.position);
  if (cachedStoryMission !== story.progress.mission) {
    activeStoryCast.clear();
    for (const name of story.cast()) activeStoryCast.add(name);
    cachedStoryMission = story.progress.mission;
  }
  for (const [name, actor] of storyCast) {
    const visible = Boolean(target && activeStoryCast.has(name) && player && player.root.position.distanceTo(target.position) < 100);
    actor.visible = visible;
    if (!visible || !target || !player) continue;
    const x = target.position.x + 1.35;
    const z = target.position.z + 0.45;
    actor.position.set(x, world.terrainHeight(x, z), z);
    actor.rotation.y = Math.atan2(player.root.position.x - x, player.root.position.z - z);
  }
}

function createContractCache(contract: SideContract): THREE.Group {
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: '#795438', roughness: 0.92 });
  const iron = new THREE.MeshStandardMaterial({ color: '#42372b', roughness: 0.72, metalness: 0.22 });
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.72, 0.72), wood);
  crate.position.y = 0.42;
  crate.castShadow = true;
  crate.receiveShadow = true;
  group.add(crate);
  for (const z of [-0.38, 0.38]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.76, 0.76), iron);
    band.position.set(-0.19, 0.42, z);
    group.add(band);
  }
  for (const y of [0.12, 0.71]) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.07, 0.78), wood);
    slat.position.y = y;
    group.add(slat);
  }
  group.position.set(contract.x, world.terrainHeight(contract.x, contract.z), contract.z);
  group.visible = false;
  scene.add(group);
  return group;
}

const contractCaches = sideContracts.map((contract) => createContractCache(contract));
const contractMarkers = sideContracts.map((contract) => {
  const marker = createMarker(new THREE.Vector3(contract.x, world.terrainHeight(contract.x, contract.z), contract.z), '#93c1a4', contract.title);
  marker.scale.setScalar(0.58);
  marker.visible = false;
  return marker;
});

function addTargetPractice(): void {
  const dark = new THREE.MeshStandardMaterial({ color: '#463527', roughness: 0.88 });
  const brass = new THREE.MeshStandardMaterial({ color: '#b4884f', roughness: 0.58, metalness: 0.35, emissive: '#2c1b0c', emissiveIntensity: 0.15 });
  for (let index = 0; index < 3; index++) {
    const x = rangePosition.x + (index - 1) * 2.5;
    const z = rangePosition.z - 14;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.7, 0.12), dark);
    post.position.set(x, world.terrainHeight(x, z) + 0.88, z);
    post.castShadow = true;
    scene.add(post);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.11, 20), brass);
    plate.rotation.x = Math.PI / 2;
    plate.position.set(x, world.terrainHeight(x, z) + 1.66, z);
    plate.castShadow = true;
    plate.userData.baseColor = '#b4884f';
    plate.userData.hit = false;
    scene.add(plate);
    rangeTargets.push(plate);
  }
}
addTargetPractice();

function updateContractMarkers(): void {
  const activeIndex = sideContractProgress.findIndex((status) => status === 1);
  contractCaches.forEach((cache, index) => { cache.visible = activeIndex === index; });
  contractMarkers.forEach((marker, index) => { marker.visible = activeIndex === index; });
}

function startTargetPractice(): void {
  practiceActive = true;
  practiceShots = 0;
  practiceHits = 0;
  for (const target of rangeTargets) {
    target.userData.hit = false;
    const material = target.material as THREE.MeshStandardMaterial;
    material.color.set(target.userData.baseColor as string);
    material.emissive.set('#2c1b0c');
  }
  notify('Hit all three plates in six shots. Press E here to reset the range.', 3.6);
}

function setActive(active: boolean): void {
  elements.hud.classList.toggle('hidden', !started);
  if (!active) {
    input.mouse.left = false;
    input.mouse.right = false;
    document.body.classList.remove('aiming');
  }
}

function beginRide(): void {
  if (!gameReady) {
    el('gameLoadStatus').textContent = 'The frontier is still loading. Ride Out will unlock when it is ready.';
    return;
  }
  started = true;
  paused = false;
  mapOpen = false;
  elements.titleScreen.classList.add('hidden');
  elements.pauseScreen.classList.add('hidden');
  elements.mapScreen.classList.add('hidden');
  setActive(true);
  requestPointerLock();
  notify('The county line is behind you now.', 3.3);
}

function showPause(): void {
  if (!started || mapOpen || serviceOpen) return;
  paused = true;
  elements.pauseScreen.classList.remove('hidden');
  document.exitPointerLock?.();
  setActive(false);
}

function resumeRide(): void {
  paused = false;
  elements.pauseScreen.classList.add('hidden');
  setActive(true);
  requestPointerLock();
}

function toggleMap(): void {
  if (!started || paused) return;
  mapOpen = !mapOpen;
  elements.mapScreen.classList.toggle('hidden', !mapOpen);
  if (mapOpen) {
    document.exitPointerLock?.();
    input.mouse.left = false;
    input.mouse.right = false;
    document.body.classList.remove('aiming');
    const travel = el('countyTravel');
    travel.replaceChildren();
    const unavailable = !player || mounted || winterActivities.active || railway.aboard || railway.seated || county.riding || bedRest.active || cinematic.active;
    travelDestinations.forEach((place) => {
      const button = document.createElement('button');
      button.textContent = place.name; button.disabled = unavailable;
      button.addEventListener('click', () => {
        if (!player || mounted || winterActivities.active || railway.aboard || railway.seated || county.riding) return;
        player.root.position.set(place.x, world.terrainHeight(place.x, place.z), place.z);
        if (place.yaw !== undefined) {
          input.cameraYaw = -place.yaw;
          input.cameraPitch = 0.1;
          player.root.rotation.y = Math.PI + input.cameraYaw;
        }
        playerVelocity.set(0, 0, 0); input.keys.clear();
        toggleMap(); notify('Arrived at ' + place.name + '.', 3);
      });
      travel.appendChild(button);
    });
  } else requestPointerLock();
}

function teleportToMapSite(x: number, z: number, name: string): void {
  if (!mapOpen || !player || paused || serviceOpen || winterActivities.active || railway.aboard || railway.seated || county.riding || bedRest.active || cinematic.active) return;

  const ground = world.terrainHeight(x, z);
  playerVelocity.set(0, 0, 0);
  input.keys.clear();
  input.mouse.left = false;
  input.mouse.right = false;
  jumpHeight = 0;
  jumpVelocity = 0;
  swimming = false;
  swimBlend = 0;
  swimExitLock = 0.8;
  inspectHorse = false;
  input.cameraYaw = 0;
  input.cameraPitch = 0.1;

  if (mounted) {
    horseHeading = Math.PI;
    horse.root.position.set(x, ground, z);
    horse.groundY = ground;
    horse.root.rotation.y = horseHeading;
    player.root.position.set(x, ground + 0.65, z);
  } else {
    player.root.position.set(x, ground, z);
  }
  player.root.rotation.y = Math.PI;

  toggleMap();
  drawHud();
  saveGame();
  notify(`Arrived at ${name}.`, 2.5);
}

function requestPointerLock(): void {
  try {
    const result = renderer.domElement.requestPointerLock?.();
    void result?.catch(() => {
      // Embedded previews and browser policies can refuse pointer lock; keyboard play remains available.
    });
  } catch {
    // Some embedded browsers throw synchronously when pointer lock is unavailable.
  }
}

function refreshFirstPersonWeapon(): void {
  if (firstPersonWeapon) {
    scene.remove(firstPersonWeapon);
    disposeWeaponModel(firstPersonWeapon);
  }
  firstPersonWeapon = createFirstPersonWeaponModel(stats.weapon);
  firstPersonWeapon.visible = input.mouse.right;
  scene.add(firstPersonWeapon);
}

function setWeapon(slot: number): void {
  if (slot < 0 || slot >= WEAPONS.length) return;
  stats.weapon = slot;
  weaponWheelOpen = false;
  document.body.classList.remove('weapon-wheel-open');
  if (player) setHeldWeapon(player, slot);
  refreshFirstPersonWeapon();
  drawHud();
  saveGame();
}

function useSupply(name: keyof typeof inventory): void {
  if (inventory[name] <= 0) {
    notify('You are out of that supply.', 1.5);
    return;
  }
  const before = [stats.health, stats.stamina, stats.focus].join(':');
  if (name === 'medicalKits') stats.health = Math.min(100, stats.health + 55);
  else if (name === 'provisions') {
    stats.health = Math.min(100, stats.health + 18);
    stats.stamina = Math.min(100, stats.stamina + 25);
  } else {
    stats.stamina = Math.min(100, stats.stamina + 45);
    stats.focus = Math.min(100, stats.focus + 28);
  }
  if (before === [stats.health, stats.stamina, stats.focus].join(':')) {
    notify('You are already in good shape.', 1.5);
    return;
  }
  inventory[name] -= 1;
  const label = name === 'medicalKits' ? 'Field dressing used. Wounds patched.' : name === 'provisions' ? 'You eat a trail ration.' : 'A tonic steadies your breath.';
  notify(label, 1.8);
  drawHud();
  saveGame();
}

function reload(): void {
  if (reloadTime > 0) return;
  const slot = stats.weapon;
  const need = WEAPONS[slot]!.mag - clips[slot]!;
  if (need <= 0 || reserves[slot]! <= 0) {
    notify(need <= 0 ? 'Your weapon is already loaded.' : 'You are out of cartridges.', 1.6);
    return;
  }
  reloadTime = 1.15;
  makeReloadSound(slot);
  window.setTimeout(() => {
    const amount = Math.min(need, reserves[slot]!);
    clips[slot] = clips[slot]! + amount;
    reserves[slot] = reserves[slot]! - amount;
    reloadTime = 0;
    drawHud();
    notify('Loaded and ready.', 1.25);
  }, 1150);
}

function findTarget(assist = false): { enemy: Enemy; hit?: THREE.Intersection<THREE.Object3D>; point: THREE.Vector3 } | undefined {
  raycaster.setFromCamera(aimPoint, camera);
  targetMeshes.length = 0;
  for (const enemy of enemies) {
    if (enemy.dead || !enemy.root.visible) continue;
    enemy.root.traverse(collectEnemyTargetMesh);
  }
  const hit = raycaster.intersectObjects(targetMeshes, false)[0];
  if (hit) {
    const enemy = enemies.find((candidate) => candidate.root === hit.object.parent || candidate.root.getObjectById(hit.object.id) !== undefined);
    if (enemy) return { enemy, hit, point: hit.point };
  }
  if (!assist) return undefined;
  let bestEnemy: Enemy | undefined;
  let bestDistance = Infinity;
  for (const enemy of enemies) {
    if (enemy.dead || !enemy.root.visible) continue;
    targetAssistPoint.copy(enemy.root.position);
    targetAssistPoint.y += 1.22;
    targetProjectedPoint.copy(targetAssistPoint).project(camera);
    if (targetProjectedPoint.z < -1 || targetProjectedPoint.z > 1) continue;
    const distance = Math.hypot(targetProjectedPoint.x - aimPoint.x, targetProjectedPoint.y - aimPoint.y);
    if (distance < 0.14 && distance < bestDistance) {
      bestEnemy = enemy;
      bestDistance = distance;
      targetBestPoint.copy(targetAssistPoint);
    }
  }
  return bestEnemy ? { enemy: bestEnemy, point: targetBestPoint } : undefined;
}

const sniperAimDirection = new THREE.Vector3();

function updateSniperReticle(scoped: boolean, enemyInSight: boolean): void {
  const animalInSight = scoped && Boolean(wildlife.raycast(
    camera.position,
    camera.getWorldDirection(sniperAimDirection),
    700,
  ));
  el('sniperScope').classList.toggle('targeting', scoped && (enemyInSight || animalInSight));
}

function firstShotObstruction(start: THREE.Vector3, point: THREE.Vector3): THREE.Vector3 | undefined {
  if (!player) return undefined;
  const offset = point.clone().sub(start);
  const distance = offset.length();
  if (distance < 0.25) return undefined;
  raycaster.set(start, offset.normalize());
  raycaster.near = 0.15;
  raycaster.far = distance - 0.18;
  const hit = raycaster.intersectObjects(shotBlockers, false)[0];
  raycaster.far = Infinity;
  return hit?.point;
}

function collectShotBlockers(): void {
  const excluded: THREE.Object3D[] = [
    ...(player ? [player.root] : []), horse.root, bountyMarker, boardMarker,
    ...contractCaches, ...contractMarkers, ...rangeTargets, ...enemies.map((enemy) => enemy.root),
    ...townfolk.map((resident) => resident.actor.root),
  ];
  shotBlockers = [];
  scene.traverse((object) => {
    let ancestor: THREE.Object3D | null = object;
    while (ancestor && ancestor !== scene) {
      if (!ancestor.visible || excluded.includes(ancestor)) return;
      if (ancestor.userData.wildlifeVisual) return;
      ancestor = ancestor.parent;
    }
    if (!(object instanceof THREE.Mesh)) return;
    const material = Array.isArray(object.material) ? object.material[0] : object.material;
    if (material?.transparent && material.opacity < 0.55) return;
    if (material instanceof THREE.MeshBasicMaterial && material.transparent) return;
    shotBlockers.push(object);
  });
}

function makeShotTrace(from: THREE.Vector3, to: THREE.Vector3, color: string): void {
  const geometry = new THREE.BufferGeometry().setFromPoints([from, to]);
  const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.88 }));
  scene.add(line);
  window.setTimeout(() => { scene.remove(line); geometry.dispose(); (line.material as THREE.Material).dispose(); }, 75);
}

function shoot(): void {
  if (!started || paused || mapOpen || !player || !input.locked || shotCooldown > 0 || reloadTime > 0) return;
  const weapon = WEAPONS[stats.weapon]!;
  if (clips[stats.weapon]! <= 0) {
    notify('Click. Empty. Press R to reload.', 1.5);
    shotCooldown = 0.45;
    return;
  }
  clips[stats.weapon] = clips[stats.weapon]! - 1;
  shotCooldown = weapon.cooldown * (input.deadEye ? 0.22 : 1);
  const cameraDirection = camera.getWorldDirection(new THREE.Vector3());
  movementForward.set(-Math.sin(input.cameraYaw), 0, -Math.cos(input.cameraYaw));
  movementRight.set(Math.cos(input.cameraYaw), 0, -Math.sin(input.cameraYaw));
  const viewModelGun = firstPersonWeapon?.userData.weapon as THREE.Group | undefined;
  const muzzleLocal = viewModelGun?.userData.muzzleLocal as THREE.Vector3 | undefined;
  const start = input.mouse.right && viewModelGun && muzzleLocal
    ? viewModelGun.localToWorld(muzzleLocal.clone())
    : player.root.position.clone()
      .addScaledVector(movementForward, 0.48)
      .addScaledVector(movementRight, 0.27)
      .add(new THREE.Vector3(0, mounted ? 0.98 : 1.32, 0));
  const direction = camera.position.clone().addScaledVector(cameraDirection, 80).sub(start).normalize();
  createMuzzleFlash(scene, start, direction, weapon.color);
  const canyonDistance = Math.hypot(player.root.position.x - world.canyonPosition.x, player.root.position.z - world.canyonPosition.z);
  makeGunshot(stats.weapon, THREE.MathUtils.clamp(0.72 - canyonDistance / 290, 0.12, 0.72));
  const result = findTarget(input.mouse.right || input.deadEye);
  if (practiceActive) {
    practiceShots += 1;
    raycaster.setFromCamera(aimPoint, camera);
    const targetHit = raycaster.intersectObjects(rangeTargets, false)[0];
    const blocked = targetHit ? firstShotObstruction(start, targetHit.point) : undefined;
    if (targetHit && !blocked && !targetHit.object.userData.hit) {
      targetHit.object.userData.hit = true;
      const material = (targetHit.object as THREE.Mesh).material as THREE.MeshStandardMaterial;
      material.color.set('#86b68b');
      material.emissive.set('#16471f');
      practiceHits += 1;
      createImpact(scene, targetHit.point, '#d5efbe');
    }
    const traceEnd = blocked ?? targetHit?.point ?? start.clone().addScaledVector(direction, 35);
    makeShotTrace(start, traceEnd, weapon.color);
    if (practiceHits >= 3) {
      practiceActive = false;
      stats.cash += 10;
      stats.honor = Math.min(100, stats.honor + 1);
      notify('Three clean plates. The range keeper pays $10.', 3);
    } else if (practiceShots >= 6) {
      practiceActive = false;
      notify(`Range closed: ${practiceHits} of 3 plates hit. Try again when ready.`, 3);
    } else notify(blocked ? 'The shot struck cover.' : targetHit ? `Range score ${practiceHits}/3 · ${6 - practiceShots} shots left.` : `Miss · ${6 - practiceShots} shots left.`, 1.3);
    drawHud();
    saveGame();
    return;
  }
  const animalHit = result ? undefined : wildlife.raycast(start, direction, weapon.scoped && input.mouse.right ? 700 : 80);
  const targetPoint = result?.point ?? animalHit?.point;
  const obstruction = targetPoint ? firstShotObstruction(start, targetPoint) : undefined;
  makeShotTrace(start, obstruction ?? targetPoint ?? start.clone().addScaledVector(direction, 35), weapon.color);
  if (result && !obstruction) {
    const { enemy, point } = result;
    const headshot = point.y > enemy.root.position.y + 1.48;
    const damage = weapon.damage * (headshot ? 1.75 : 1) * (input.deadEye ? 1.2 : 1);
    enemy.health -= damage;
    createImpact(scene, point, headshot ? '#f7e2a6' : '#d78b62');
    if (enemy.health <= 0) {
      enemy.health = 0;
      enemy.dead = true;
      enemy.root.rotation.x = -Math.PI / 2;
      enemy.root.position.y = world.terrainHeight(enemy.root.position.x, enemy.root.position.z) + 0.1;
      enemy.mixer?.stopAllAction();
      stats.kills += 1;
      stats.honor = Math.min(100, stats.honor + (enemy.bounty ? 3 : 1));
      deadSeeds.add(enemy.seed);
      saveGame();
      notify(enemy.bounty ? 'One of the Red Wash gang is down.' : 'Bandit down. Keep your eyes up.', 2.1);
      if (enemy.bounty && enemies.filter((other) => other.bounty && (other.dead || other === enemy)).length >= 3) {
        notify('The canyon has gone quiet. Bring your proof to Sheriff Bell.', 4);
      }
    } else notify(headshot ? 'Clean hit.' : 'Hit.', 0.8);
  } else if (animalHit && !obstruction) {
    const harvest = wildlife.killByShot(animalHit.id);
    if (harvest) {
      inventory.provisions = Math.min(99, inventory.provisions + harvest.provisions);
      stats.honor = Math.max(0, stats.honor - 1);
      createImpact(scene, animalHit.point, '#b77953');
      notify(`${harvest.message} · ${harvest.provisions} provisions recovered.`, 2.4);
      saveGame();
    }
  } else if (obstruction) notify('The shot struck cover.', 0.9);
  drawHud();
}

function damagePlayer(amount: number): void {
  if (!player) return;
  stats.health = Math.max(0, stats.health - amount * (fortifiedTime > 0 ? 0.72 : 1));
  if (stats.health <= 0) {
    stats.health = 68;
    stats.stamina = 60;
    player.root.position.set(-5, world.terrainHeight(-5, 40), 40);
    playerVelocity.set(0, 0, 0);
    restoreWagonHorse();
    mounted = false;
    horse.mounted = false;
    notify('You wake at Willow Camp, sore and short on supplies.', 3.8);
    saveGame();
  }
  drawHud();
}

function getInteraction(): { kind: string; distance: number; label: string; contractIndex?: number; residentIndex?: number; animalId?: number; horseCoatId?: HorseCoatId; gardenAction?: GardenInteraction; railAction?: RailAction; countyAction?: CountyAction; boatId?: number; wagonHorseIndex?: number; buildingIndex?: number } | undefined {
  if (!player) return undefined;
  const p = player.root.position;
  if (activeImportedInterior) return { kind: 'building-exit', distance: 0, label: `Exit ${activeImportedInterior.name}` };
  if (!mounted) {
    const building = importedInteriors
      .map((item, buildingIndex) => ({ item, buildingIndex, distance: Math.hypot(p.x - item.outside.x, p.z - item.outside.z) }))
      .filter((entry) => entry.distance <= 3.3 && Math.abs(p.y - entry.item.outside.y) < 2.4)
      .sort((a, b) => a.distance - b.distance)[0];
    if (building) return {
      kind: 'building-enter',
      distance: building.distance,
      label: building.item.doorOpen ? `Press E to enter ${building.item.name}` : 'Press E to open door',
      buildingIndex: building.buildingIndex,
    };
  }
  if (!mounted) {
    const boatPrompt = stationBoats.nearby(p);
    if (boatPrompt) return { kind: boatPrompt.kind, distance: boatPrompt.distance, label: boatPrompt.label, boatId: boatPrompt.id };
  }
  const winterPrompt = winterActivities.nearby(p);
  if (winterPrompt) return { kind: winterPrompt.kind, distance: winterPrompt.distance, label: winterPrompt.label };
  if (mounted) return { kind: 'horse', distance: 0, label: 'Dismount' };
  const wagonHorsePrompt = wagonHorses
    .map((wagonHorse, wagonHorseIndex) => ({ wagonHorse, wagonHorseIndex, distance: p.distanceTo(wagonHorse.worldPosition()) }))
    .filter((entry) => entry.wagonHorse.model?.visible && entry.distance <= 3.7)
    .sort((a, b) => a.distance - b.distance)[0];
  if (wagonHorsePrompt) return {
    kind: 'wagon-horse', distance: wagonHorsePrompt.distance, label: 'Mount the wagon horse',
    wagonHorseIndex: wagonHorsePrompt.wagonHorseIndex,
  };
  // Sitting and standing are immediate actions; keep nearby story or service
  // prompts from masking a bench or train-seat interaction.
  if (!county.riding) {
    const seatAction = railway.interaction(p, [...settlement.seats, ...county.seats]);
    if (seatAction?.kind === 'sit' || seatAction?.kind === 'stand') {
      return { kind: 'rail', distance: 0, label: seatAction.label, railAction: seatAction };
    }
  }
  if (!railway.aboard && !county.riding) {
    const saleHorse=horsePaddocks?.nearby(p);
    if(saleHorse) {
      const coat=horseCoats.find(c=>c.id===saleHorse)!;
      return {kind:'stable',distance:0,label:'Visit '+coat.name,horseCoatId:saleHorse};
    }
    if (stable.job!==null) {
      const target=jobTargets[stable.job]!;
      if (Math.hypot(p.x-target.x,p.z-target.z)<3.5 && Math.abs(p.y-target.y)<2.5)
        return {kind:'work-delivery',distance:0,label:'Deliver '+civilianJobs[stable.job]!.cargo};
    }
    if (Math.hypot(p.x-stablePosition.x,p.z-stablePosition.z)<3.4 && Math.abs(p.y-stablePosition.y)<2.5)
      return {kind:'stable',distance:0,label:'Browse horses and paid deliveries'};
  }
  if (!railway.aboard && !county.riding) {
    const life = frontierLife.nearby(p);
    if (life) return { kind: 'frontier-' + life, distance: 0, label: life === 'contact' ? 'Speak to faction contact' : 'Check marked bank desk' };
  }
  const storyAction = story.interaction(p);
  if (storyAction && !railway.aboard && !county.riding) return { kind: 'story', distance: 0, label: storyAction };
  if (!railway.aboard) {
    const countyAction = county.interaction(p);
    if (countyAction) return { kind: 'county', distance: 0, label: countyAction.label, countyAction };
    if (county.riding) return undefined;
  }
  const railAction = railway.interaction(p, [...settlement.seats, ...county.seats]);
  if (railAction) return { kind: 'rail', distance: 0, label: railAction.label, railAction };
  if (railway.aboard) return undefined;
  const gardenAction = garden.nearby(p);
  if (gardenAction) return { kind: 'garden', distance: 0, label: gardenAction.kind === 'bench' ? 'Use garden workbench' : 'Tend garden bed', gardenAction };
  if (Math.hypot(p.x - ranchLocation.x, p.z - ranchLocation.z) < 4
    && Math.abs(p.y - world.terrainHeight(ranchLocation.x, ranchLocation.z)) < 3) {
    return { kind: 'wildlife-ranch', distance: 0, label: 'Manage Willow Ranch' };
  }
  const activeContract = sideContractProgress.findIndex((status) => status === 1 || status === 2);
  const boardLabel = stats.bountyPaid
    ? activeContract >= 0 && sideContractProgress[activeContract] === 2 ? 'Turn in the county notice' : sideContractProgress.every((status) => status === 3) ? 'Read the county notices' : 'Take a county notice'
    : !stats.bountyAccepted ? 'Read the bounty board' : enemies.filter((e) => e.bounty && e.dead).length >= 3 ? 'Collect your bounty' : 'Check the bounty board';
  const candidates: { kind: string; pos: THREE.Vector3; radius: number; label: string; contractIndex?: number; wagonHorseIndex?: number }[] = [
    { kind: 'clothier', pos: clothierPosition, radius: 4, label: 'Browse the Clothier’s outfits' },
    { kind: 'board', pos: world.boardPosition, radius: 3.3, label: boardLabel },
    { kind: 'horse', pos: horse.root.position, radius: 3.3, label: 'Mount your horse' },
    { kind: 'camp', pos: world.campPosition, radius: 9, label: 'Rest in a Willow Camp tent · 6 hours' },
    { kind: 'ledger', pos: campLedgerPosition, radius: 2.5, label: 'Read the Willow Camp ledger' },
    { kind: 'range', pos: rangePosition, radius: 3.4, label: practiceActive ? 'Reset target practice' : 'Try target practice' },
    { kind: 'hospital', pos: new THREE.Vector3(-51, world.terrainHeight(-51, -33), -33), radius: 3.5, label: 'Visit the town doctor · $8' },
  ];
  if (activeContract >= 0 && sideContractProgress[activeContract] === 1) {
    const contract = sideContracts[activeContract]!;
    candidates.push({ kind: 'contract-cache', pos: new THREE.Vector3(contract.x, 0, contract.z), radius: 2.8, label: `Recover: ${contract.title}`, contractIndex: activeContract });
  }
  const dead = enemies.filter((enemy) => enemy.dead).map((enemy) => ({ kind: 'loot', pos: enemy.root.position, radius: 2.6, label: 'Search the bandit' }));
  const near = [...candidates, ...dead].map((item) => ({ ...item, distance: Math.hypot(p.x - item.pos.x, p.z - item.pos.z) })).filter((item) => item.distance <= item.radius).sort((a, b) => a.distance - b.distance)[0];
  const animal = wildlife.nearby(p);
  if (animal && (!near || Math.hypot(p.x - animal.x, p.z - animal.z) < near.distance))
    return { kind: 'wildlife-animal', distance: 0, label: `Interact with ${wildlife.name(animal).toLowerCase()}`, animalId: animal.id };
  if (near) return near;
  const residentIndex = townfolk.findIndex((resident) => Math.hypot(p.x - resident.actor.root.position.x, p.z - resident.actor.root.position.z) < 3.3);
  if (residentIndex >= 0) {
    const role = townfolk[residentIndex]!.role;
    return { kind: role === 'Saloon keeper' ? 'blackjack' : 'neighbor', distance: 2, label: role === 'Saloon keeper' ? 'Play saloon blackjack · $5' : `Talk with ${role.toLowerCase()}`, residentIndex };
  }
  return undefined;
}

function restoreWagonHorse(): void {
  if (mountedWagonHorseIndex === undefined) return;
  const wagonHorse = wagonHorses[mountedWagonHorseIndex];
  if (wagonHorse) {
    // Preserve its current world transform so a ridden wagon does not snap
    // back to its original spawn point when the player steps down.
    wagonHorse.scene.attach(wagonHorse.cart);
    if (wagonHorse.model) wagonHorse.model.visible = true;
  }
  const side = new THREE.Vector3(Math.cos(horse.root.rotation.y), 0, -Math.sin(horse.root.rotation.y));
  horse.root.position.addScaledVector(side, 2.1);
  horse.groundY = world.terrainHeight(horse.root.position.x, horse.root.position.z);
  horse.root.position.y = horse.groundY;
  mountedWagonHorseIndex = undefined;
}

function placeMountedRider(): void {
  if (!player) return;
  if (mountedWagonHorseIndex === undefined) {
    player.root.position.set(horse.root.position.x, horse.root.position.y + 0.65, horse.root.position.z);
    return;
  }
  // Wagon controls move the draft horse, while the rider sits on the carriage
  // bench instead of hovering on the horse's back.
  const seat = new THREE.Vector3(0, 1.05, -1.35).applyAxisAngle(new THREE.Vector3(0, 1, 0), horse.root.rotation.y);
  player.root.position.copy(horse.root.position).add(seat);
}

function toggleHorseMount(wagonHorseIndex?: number): void {
  if (!player) return;
  mounted = !mounted;
  horseCalled = false;
  playerVelocity.set(0, 0, 0);
  if (mounted) {
    if (wagonHorseIndex !== undefined) {
      const wagonHorse = wagonHorses[wagonHorseIndex];
      if (!wagonHorse?.model) { mounted = false; return; }
      mountedWagonHorseIndex = wagonHorseIndex;
      const target = wagonHorse.worldPosition();
      horse.root.position.copy(target);
      horse.groundY = target.y;
      horse.root.rotation.set(0, wagonHorse.heading(), 0);
      wagonHorse.model.visible = false;
      wagonHorse.cart.parent?.remove(wagonHorse.cart);
      horse.root.add(wagonHorse.cart);
      wagonHorse.cart.position.set(0, 0, -3);
      wagonHorse.cart.rotation.set(0, 0, 0);
    }
    placeMountedRider();
    setMountedPose(player, true);
    horseHeading = horse.root.rotation.y;
    input.cameraYaw = horseHeading - Math.PI;
    inspectHorse = false;
    notify('Easy now. Let the mare find her feet.', 2.1);
  } else {
    movementRight.set(Math.cos(input.cameraYaw), 0, -Math.sin(input.cameraYaw));
    const dismount = resolveWorldPosition(player.root.position.x, player.root.position.z, player.root.position.x + movementRight.x * 1.25, player.root.position.z + movementRight.z * 1.25, 0.43);
    const ground = railway.floorAt(dismount.x, dismount.y, horse.groundY) ?? county.floorAt(dismount.x, dismount.y, horse.groundY)
      ?? townFloor(dismount.x, dismount.y, horse.groundY) ?? world.terrainHeight(dismount.x, dismount.y);
    player.root.position.set(dismount.x, ground, dismount.y);
    setMountedPose(player, false);
    restoreWagonHorse();
    notify('Back on solid ground.', 1.4);
  }
  horse.mounted = mounted;
}

function interact(): void {
  if (jumpHeight > 0 || jumpVelocity !== 0 || cinematic.active) return;
  const choice = getInteraction();
  if (!choice || !player) return;
  if (choice.kind === 'building-enter' && choice.buildingIndex !== undefined) {
    const building = importedInteriors[choice.buildingIndex];
    if (building && !building.doorOpen) {
      building.doorOpen = true;
      building.doorPivot.rotation.y = 1.38;
      building.doorCollider.enabled = false;
      notify('The door swings open.', 1.1);
    } else enterImportedInterior(choice.buildingIndex);
  } else if (choice.kind === 'building-exit') {
    exitImportedInterior();
  } else if ((choice.kind === 'boat' || choice.kind === 'boat-dismount')
    && stationBoats.interact(choice.kind, choice.boatId, player)) {
    playerVelocity.set(0, 0, 0);
    setMountedPose(player, false);
    setAimPose(player, false);
    input.cameraYaw = player.root.rotation.y - Math.PI;
    notify(choice.kind === 'boat'
      ? 'You ease into the skiff. W/S row, A/D steer, and E steps back ashore.'
      : 'You step onto the creek bank.', 3.2);
  } else if (choice.kind === 'garden' && choice.gardenAction) {
    openGarden(choice.gardenAction);
  } else if (choice.kind === 'wildlife-ranch') {
    openWildlife('ranch');
  } else if (choice.kind === 'wildlife-animal') {
    openWildlife('animal', choice.animalId);
  } else if (choice.kind === 'frontier-contact') {
    openFaction();
  } else if (choice.kind === 'frontier-bank') {
    frontierLife.collectBankJob(); saveGame();
    playScene('Bank assignment', frontierLife.progress.allegiance === 'law' ? 'The register is checked. Report to your contact.' : 'The payroll is collected. Return to your contact.');
  } else if (choice.kind === 'story') {
    openStory();
  } else if (choice.kind === 'stable') {
    openStable(choice.horseCoatId);
  } else if (choice.kind === 'work-delivery' && stable.job!==null) {
    const job=civilianJobs[stable.job]!; stats.cash+=job.pay; stable.job=null;
    trackedRoute='story'; routeSelect.value='story'; saveGame(); drawHud(); notify(`${job.name} delivered. Earned $${job.pay}.`,4);
  } else if (choice.kind === 'clothier') {
    openClothier();
  } else if (choice.kind === 'ledger') {
    openCampLedger();
  } else if (choice.kind === 'blackjack') {
    openBlackjack();
  } else if (choice.kind === 'county' && choice.countyAction) {
    const priorMission = `${county.progress.river}:${county.progress.cable}:${county.progress.mine}`;
    const result = county.perform(choice.countyAction, player);
    playerVelocity.set(0, 0, 0);
    if (result.menu) openService(result.menu, result.room ?? 1);
    else {
      applyCountyResult(result);
      if (priorMission !== `${county.progress.river}:${county.progress.cable}:${county.progress.mine}`) {
        playScene('County assignment', result.message);
      }
    }
  } else if (choice.kind === 'rail' && choice.railAction) {
    if (choice.railAction.kind === 'heist' && railway.progress.heist === 0 && frontierLife.progress.allegiance !== 'outlaw') {
      notify('Join the outlaws at the Willow Camp faction contact to take the freight job.', 4); return;
    }
    const previousHeist = railway.progress.heist;
    const result = railway.perform(choice.railAction, player);
    stats.cash += result.cash ?? 0;
    stats.honor = THREE.MathUtils.clamp(stats.honor + (result.honor ?? 0), -100, 100);
    stats.wanted = Math.min(3, stats.wanted + (result.wanted ?? 0));
    playerVelocity.set(0, 0, 0);
    notify(result.message, 4.5);
    if (railway.progress.heist !== previousHeist) {
      saveGame(); playScene(railway.progress.heist === 1 ? 'County Freight' : 'Freight job complete', result.message);
    }
  } else if (choice.kind === 'horse' || choice.kind === 'wagon-horse') {
    toggleHorseMount(choice.wagonHorseIndex);
  } else if (choice.kind === 'snowboard' || choice.kind === 'wolf-sled' || choice.kind === 'winter-dismount') {
    if (winterActivities.interact(choice.kind as WinterRide | 'winter-dismount', player.root)) {
      playerVelocity.set(0, 0, 0);
      if (choice.kind === 'winter-dismount') {
        setMountedPose(player, false);
        player.model.rotation.x = 0;
        notify('You step off onto the packed snow.', 2);
      } else {
        input.cameraYaw = player.root.rotation.y - Math.PI;
        setMountedPose(player, choice.kind === 'wolf-sled');
        notify(choice.kind === 'snowboard'
          ? 'Frostfang Run: W builds speed, A/D steer, S brakes, and Space jumps.'
          : 'Frostfang sled: W pulls the team forward, A/D steer, S brakes, and Space jumps.', 4);
      }
    }
  } else if (choice.kind === 'board') {
    if (!stats.bountyAccepted) {
      stats.bountyAccepted = true;
      bountyMarker.visible = true;
      notify('Three Red Wash riders. Last seen north of the river. Bring the county some peace.', 4.6);
    } else if (!stats.bountyPaid && enemies.filter((enemy) => enemy.bounty && enemy.dead).length >= 3) {
      stats.bountyPaid = true;
      stats.cash += 85;
      stats.honor = Math.min(100, stats.honor + 15);
      stats.wanted = Math.max(0, stats.wanted - 1);
      bountyMarker.visible = false;
      notify('Sheriff Bell pays $85. The town remembers who came back.', 4.1);
    } else if (stats.bountyPaid) {
      const active = sideContractProgress.findIndex((status) => status === 1 || status === 2);
      if (active >= 0 && sideContractProgress[active] === 2) {
        const contract = sideContracts[active]!;
        sideContractProgress[active] = 3;
        stats.cash += contract.reward;
        stats.honor = Math.min(100, stats.honor + 4);
        notify(`${contract.title} complete. The clerk pays $${contract.reward}.`, 3.6);
      } else if (active >= 0) {
        notify(`You already took “${sideContracts[active]!.title}.” Find the marked crate.`, 3);
      } else {
        const next = sideContractProgress.findIndex((status) => status === 0);
        if (next >= 0) {
          sideContractProgress[next] = 1;
          const contract = sideContracts[next]!;
          notify(`Notice accepted: ${contract.title}. ${contract.description}.`, 4.2);
        } else notify('No new notices today. The road is yours.', 2.2);
      }
    }
    else notify('The Red Wash gang is still out there. Check the canyon north-east.', 2.6);
  } else if (choice.kind === 'contract-cache' && choice.contractIndex !== undefined) {
    const contract = sideContracts[choice.contractIndex]!;
    sideContractProgress[choice.contractIndex] = 2;
    notify(`${contract.title} recovered. Return it to the bounty board.`, 3.6);
    updateContractMarkers();
  } else if (choice.kind === 'range') {
    startTargetPractice();
  } else if (choice.kind === 'camp') {
    startCampRest();
  } else if (choice.kind === 'hospital') {
    if (stats.cash < 8) notify('The doctor will treat you for $8. Come back when you can pay.', 2.8);
    else if (stats.health >= 100 && inventory.medicalKits >= 99) notify('You are in fine health, and your field kit is already full.', 2.2);
    else {
      stats.cash -= 8;
      stats.health = Math.min(100, stats.health + 40);
      inventory.medicalKits = Math.min(99, inventory.medicalKits + 1);
      notify('The doctor patches your wounds and packs a fresh field dressing.', 3.1);
    }
  } else if (choice.kind === 'loot') {
    stats.cash += 3 + Math.floor(Math.random() * 9);
    reserves[stats.weapon] = Math.min(80, reserves[stats.weapon]! + 4);
    const supplyRoll = Math.random();
    let supplyText = 'loose cartridges';
    if (supplyRoll < 0.2) { inventory.medicalKits = Math.min(99, inventory.medicalKits + 1); supplyText = 'a field dressing'; }
    else if (supplyRoll < 0.62) { inventory.provisions = Math.min(99, inventory.provisions + 1); supplyText = 'trail provisions'; }
    else if (supplyRoll < 0.76) { inventory.tonics = Math.min(99, inventory.tonics + 1); supplyText = 'a tonic'; }
    const enemy = enemies.find((item) => item.dead && Math.hypot(item.root.position.x - player!.root.position.x, item.root.position.z - player!.root.position.z) < 3);
    if (enemy) enemy.root.visible = false;
    notify(`A few dollars, cartridges, and ${supplyText}.`, 2.4);
  } else if (choice.kind === 'neighbor' && choice.residentIndex !== undefined) {
    const resident = townfolk[choice.residentIndex];
    if (resident) notify(resident.greeting, 3.2);
  }
  updateObjective();
  updateJournal();
  drawHud();
  saveGame();
}

function updatePrompt(): void {
  const room = getPlayerInterior();
  if (room) {
    const projected = room.door.clone().project(camera);
    const x = (projected.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-projected.y * 0.5 + 0.5) * window.innerHeight;
    const arrow = projected.x < 0 ? '←' : projected.x > 1 ? '→' : projected.y < -1 ? '↓' : '↑';
    exitGuide.textContent = `${arrow} EXIT`;
    exitGuide.style.left = `${THREE.MathUtils.clamp(x, 56, window.innerWidth - 56)}px`;
    exitGuide.style.top = `${THREE.MathUtils.clamp(y, 72, window.innerHeight - 72)}px`;
    exitGuide.classList.remove('hidden');
  } else exitGuide.classList.add('hidden');
  const option = getInteraction();
  if (option) {
    elements.promptText.textContent = option.label;
    elements.prompt.classList.remove('hidden');
  } else elements.prompt.classList.add('hidden');
}

function updatePlayer(delta: number): void {
  if (!player) return;
  const wagonRideStart = mountedWagonHorseIndex === undefined ? undefined : horse.root.position.clone();
  if (stationBoats.active) {
    stationBoats.tick(delta, player, input.keys, { get value() { return input.cameraYaw; }, set value(value: number) { input.cameraYaw = value; } });
    playerVelocity.set(0, 0, 0);
    jumpHeight = 0; jumpVelocity = 0;
    if (player.currentAction) player.currentAction.paused = true;
    return;
  }
  if (winterActivities.active) {
    const handled = winterActivities.tick(delta, player.root, input.keys, { get value() { return input.cameraYaw; }, set value(value: number) { input.cameraYaw = value; } }, world.clockTime);
    if (handled) {
      winterActivities.syncPlayer(player.root);
      playerVelocity.set(0, 0, 0);
      if (winterActivities.currentRide === 'wolf-sled') {
        advanceActor(player, delta, false, false, 0);
        setMountedPose(player, true);
      } else {
        setMountedPose(player, false);
        setIdleMotion(player, world.clockTime, winterActivities.currentSpeed < .15);
        advanceActor(player, delta, winterActivities.currentSpeed > .15, false, THREE.MathUtils.clamp(winterActivities.currentSpeed / actorModel.walkSpeed, .15, 2.3));
        player.model.rotation.x = .16;
      }
      return;
    }
  }
  if (railway.seated || county.riding) {
    jumpHeight = 0; jumpVelocity = 0;
    playerVelocity.set(0, 0, 0);
    if (player.currentAction) player.currentAction.paused = true;
    return;
  }
  movementForward.set(-Math.sin(input.cameraYaw), 0, -Math.cos(input.cameraYaw));
  movementRight.set(Math.cos(input.cameraYaw), 0, -Math.sin(input.cameraYaw));
  const move = movementInput.set(0, 0, 0);
  const forwardInput = Number(input.keys.has('w') || input.keys.has('arrowup')) - Number(input.keys.has('s') || input.keys.has('arrowdown'));
  const steerInput = Number(input.keys.has('d') || input.keys.has('arrowright')) - Number(input.keys.has('a') || input.keys.has('arrowleft'));
  let mountedDrive = 0;
  if (mounted) {
    // From behind the horse, camera-right is opposite positive world yaw.
    // Negate the screen-relative A/D input so D turns right and A turns left.
    const headingChange = -steerInput * delta * (0.55 + Math.min(1, playerVelocity.length() / 4) * 1.05);
    horseHeading += headingChange;
    input.cameraYaw = Math.atan2(Math.sin(input.cameraYaw + headingChange), Math.cos(input.cameraYaw + headingChange));
    const vx = playerVelocity.x, vz = playerVelocity.z;
    playerVelocity.x = Math.cos(headingChange) * vx + Math.sin(headingChange) * vz;
    playerVelocity.z = -Math.sin(headingChange) * vx + Math.cos(headingChange) * vz;
    mountedDrive = forwardInput;
    move.set(Math.sin(horseHeading) * mountedDrive, 0, Math.cos(horseHeading) * mountedDrive);
  } else {
    move.addScaledVector(movementForward, forwardInput).addScaledVector(movementRight, steerInput);
  }
  const inputMoving = move.lengthSq() > 0;
  if (inputMoving) move.normalize();
  swimExitLock = Math.max(0, swimExitLock - delta);
  const riderHeight = mounted ? (mountedWagonHorseIndex === undefined ? 0.65 : 1.05) : 0;
  const feetY = player.root.position.y - riderHeight;
  const oldWater = waterLevelAt(player.root.position.x, player.root.position.z);
  const oldFloor = !mounted ? walkFloor(player.root.position.x, player.root.position.z, feetY - jumpHeight) : undefined;
  const waterDepth = oldWater === undefined ? 0 : oldWater - world.terrainHeight(player.root.position.x, player.root.position.z);
  // Retain swimming in moderately shallow water to avoid flickering at the shore.
  swimming = swimming && !mounted && swimExitLock <= 0 && oldFloor === undefined && waterDepth > 0.55;
  const crouching = input.keys.has('c') && !mounted && !swimming && !winterActivities.active;
  crouchBlend = THREE.MathUtils.damp(crouchBlend, crouching ? 1 : 0, 11, delta);
  const sprint = !crouching && input.keys.has('shift') && stats.stamina > 1;
  let speed = mounted ? (sprint ? 11.2 : input.keys.has('control') ? 1.8 : 5.0) : (sprint ? 11.4 : 3.4);
  if (crouching) speed = 1.75;
  if (swimming) speed = 2.35;
  if (input.deadEye) speed *= 0.82;
  if (sprint && inputMoving && !swimming) stats.stamina = Math.max(0, stats.stamina - delta * (mounted ? 4.2 : 3.8));
  else stats.stamina = Math.min(100, stats.stamina + delta * 11.5);
  const oldX = player.root.position.x;
  const oldZ = player.root.position.z;
  const reversing = mounted && mountedDrive !== 0 && playerVelocity.dot(move) < 0;
  const desiredVelocity = move.multiplyScalar(speed);
  // Keep the requested heading intact; subtracting momentum from this vector
  // directly made the facing direction spin as the velocity changed.
  const velocityChange = desiredVelocity.clone().sub(playerVelocity);
  const acceleration = reversing ? 18 : inputMoving ? (mounted ? 5.5 : sprint ? 32 : 28) : mounted ? 18 : 34;
  const maxChange = acceleration * delta;
  if (velocityChange.length() > maxChange) velocityChange.setLength(maxChange);
  playerVelocity.add(velocityChange);
  let requestedX = oldX + playerVelocity.x * delta;
  let requestedZ = oldZ + playerVelocity.z * delta;
  const stepDistance = Math.hypot(requestedX - oldX, requestedZ - oldZ);
  const airborne = jumpVelocity !== 0 || jumpHeight > 0;
  const nextTerrain = world.terrainHeight(requestedX, requestedZ);
  if (oldFloor === undefined && !swimming && nextTerrain > feetY + Math.max(0.36, stepDistance * 0.9)) {
    requestedX = oldX;
    requestedZ = oldZ;
    playerVelocity.set(0, 0, 0);
  }
  const radius = mounted ? 0.92 : 0.43;
  const resolved = resolveWorldPosition(oldX, oldZ, requestedX, requestedZ, radius, feetY, resolvedPlayerPosition);
  {
    // Surface transitions are checked centrally. The railway and county
    // checks still enforce their solid obstacles.
    const allowDrop = airborne || !mounted;
    if (!railway.canMove(oldX, oldZ, resolved.x, oldZ, feetY, radius, allowDrop)
      || !county.canMove(oldX, oldZ, resolved.x, oldZ, feetY, radius, allowDrop)
      || (!airborne && !mounted && !canLeaveWalkFloor(oldFloor, resolved.x, oldZ, feetY))) resolved.x = oldX;
    if (!railway.canMove(oldX, oldZ, resolved.x, resolved.y, feetY, radius, allowDrop)
      || !county.canMove(oldX, oldZ, resolved.x, resolved.y, feetY, radius, allowDrop)
      || (!airborne && !mounted && !canLeaveWalkFloor(oldFloor, resolved.x, resolved.y, feetY))) resolved.y = oldZ;
  }
  if (activeImportedInterior) {
    const room = activeImportedInterior.bounds;
    resolved.x = THREE.MathUtils.clamp(resolved.x, room.minX + radius + 0.08, room.maxX - radius - 0.08);
    resolved.y = THREE.MathUtils.clamp(resolved.y, room.minZ + radius + 0.08, room.maxZ - radius - 0.08);
  }
  if (Math.abs(resolved.x - requestedX) > 0.01) playerVelocity.x = 0;
  if (Math.abs(resolved.y - requestedZ) > 0.01) playerVelocity.z = 0;
  player.root.position.x = resolved.x;
  player.root.position.z = resolved.y;
  const moving = Math.hypot(resolved.x - oldX, resolved.y - oldZ) > 0.0001;
  const groundReference = feetY - jumpHeight;
  const targetFloor = walkFloor(player.root.position.x, player.root.position.z, groundReference, airborne ? 2.4 : 1.35);
  const targetGround = targetFloor ?? world.terrainHeight(player.root.position.x, player.root.position.z);
  const nextWater = waterLevelAt(player.root.position.x, player.root.position.z);
  // Enter when reaching deep water from a bank or when descending into it.
  // An airborne character above the surface must still fall into the water.
  if (!mounted && targetFloor === undefined && swimExitLock <= 0 && nextWater !== undefined
    && nextWater - targetGround > 0.8
    && (swimming || (!airborne && feetY <= nextWater + 1.1) || (jumpVelocity <= 0 && feetY <= nextWater + 0.35))) swimming = true;
  let nextFeet = targetGround;
  if (swimming) {
    const surface = nextWater;
    if (surface !== undefined && targetFloor === undefined && surface - targetGround > 0.55) {
      nextFeet = THREE.MathUtils.damp(feetY, Math.max(targetGround, surface - 0.92 + Math.sin(world.clockTime * 3.5) * 0.04), 7, delta);
      jumpHeight = 0; jumpVelocity = 0;
    } else swimming = false;
  }
  if (!swimming && (airborne || targetGround < feetY - 0.4)) {
    jumpVelocity -= (mounted ? 20 : 18) * delta;
    nextFeet = feetY + jumpVelocity * delta;
    if (nextFeet <= targetGround && jumpVelocity <= 0) { nextFeet = targetGround; jumpVelocity = 0; }
    jumpHeight = Math.max(0, nextFeet - targetGround);
  } else if (!swimming) {
    jumpHeight = 0; jumpVelocity = 0;
  }
  if (mounted) {
    if (mountedWagonHorseIndex === undefined) {
      horse.root.position.x = player.root.position.x;
      horse.root.position.z = player.root.position.z;
    } else {
      const seatOffset = new THREE.Vector3(0, 1.05, -1.35).applyAxisAngle(new THREE.Vector3(0, 1, 0), horseHeading);
      horse.root.position.x = player.root.position.x - seatOffset.x;
      horse.root.position.z = player.root.position.z - seatOffset.z;
    }
    horse.root.position.y = nextFeet;
    horse.groundY = targetGround;
    horse.root.rotation.y = horseHeading;
    player.root.position.y = nextFeet + riderHeight;
  } else player.root.position.y = nextFeet;
  if ((inputMoving || input.mouse.right || input.deadEye) && !mounted) {
    const targetYaw = inputMoving ? Math.atan2(move.x, move.z) : input.cameraYaw + Math.PI;
    const turn = Math.atan2(Math.sin(targetYaw - player.root.rotation.y), Math.cos(targetYaw - player.root.rotation.y));
    player.root.rotation.y += turn * (1 - Math.exp(-delta * 13));
  }
  if (mounted) player.root.rotation.y = horseHeading;
  swimStroke(player, world.clockTime, false);
  setIdleMotion(player, world.clockTime, !moving && !mounted && !swimming);
  advanceActor(player, delta, moving && !mounted && !swimming, sprint && moving && !swimming, THREE.MathUtils.clamp(playerVelocity.length() / actorModel.walkSpeed, 0.08, 2.65));
  setMountedPose(player, mounted);
  const airPose = Math.min(1, jumpHeight / (mounted ? 0.8 : 0.55));
  if (!mounted) setJumpPose(player, airPose);
  swimBlend = mounted ? 0 : THREE.MathUtils.damp(swimBlend, swimming ? 1 : 0, 9, delta);
  player.model.rotation.x = -0.85 * swimBlend + (mounted ? -airPose * 0.13 : -airPose * 0.08) * (1 - swimBlend) + crouchBlend * 0.12;
  setCrouchPose(player, crouchBlend);
  setAimPose(player, !swimming && (input.mouse.right || input.deadEye));
  if (swimBlend > 0.01) swimStroke(player, world.clockTime, true, swimBlend);
  if (mounted) {
    animateHorse(horse, delta, moving, true, playerVelocity.length(), airPose, nextFeet - targetGround);
    // The rider follows the animated saddle, including the jump and gait bob.
    placeMountedRider();
  }
  if (wagonRideStart && mountedWagonHorseIndex !== undefined) {
    const wagonHorse = wagonHorses[mountedWagonHorseIndex];
    if (wagonHorse) {
      const dx = horse.root.position.x - wagonRideStart.x;
      const dz = horse.root.position.z - wagonRideStart.z;
      rollWagonCart(wagonHorse, dx * Math.sin(horseHeading) + dz * Math.cos(horseHeading));
    }
  }
  if (!input.deadEye) stats.focus = Math.min(100, stats.focus + delta * 2.2);
  if (input.deadEye) stats.focus = Math.max(0, stats.focus - delta * 23);
  if (stats.focus <= 0 && input.deadEye) toggleDeadEye(false);
}

function updateCalledHorse(delta: number): void {
  if (!player) return;
  if (horseCalled && !mounted) {
    const difference = horseToPlayer.copy(player.root.position).sub(horse.root.position);
    difference.y = 0;
    const distance = difference.length();
    if (distance < 2.4) horseCalled = false;
    else {
      difference.normalize();
      const step = Math.min(6.5 * delta, distance - 2.2);
      const hx = horse.root.position.x, hz = horse.root.position.z, hy = horse.groundY;
      const heading = Math.atan2(difference.x, difference.z);
      const next = resolvedHorsePosition.set(hx, hz);
      let bestProgress = 0, bestTurn = 0;
      // Try the direct route first, then follow the same side of an obstacle.
      for (const offset of [0, horseAvoidSide * Math.PI / 4, horseAvoidSide * Math.PI / 2,
        -horseAvoidSide * Math.PI / 4, -horseAvoidSide * Math.PI / 2, horseAvoidSide * Math.PI * 0.75]) {
        const nx = hx + Math.sin(heading + offset) * step, nz = hz + Math.cos(heading + offset) * step;
        const candidate = resolveWorldPosition(hx, hz, nx, nz, 0.92, hy, horseCandidate);
        if (!railway.canMove(hx, hz, candidate.x, candidate.y, hy, 0.92) || !county.canMove(hx, hz, candidate.x, candidate.y, hy, 0.92)) continue;
        const progress = Math.hypot(candidate.x - hx, candidate.y - hz);
        if (progress > bestProgress) { next.copy(candidate); bestProgress = progress; bestTurn = offset; }
        if (progress >= step * 0.85) break;
      }
      if (bestTurn !== 0) horseAvoidSide = Math.sign(bestTurn);
      if (bestProgress > 0.0001) horse.root.rotation.y = Math.atan2(next.x - hx, next.y - hz);
      horse.root.position.x = next.x;
      horse.root.position.z = next.y;
      horse.root.position.y = railway.floorAt(next.x, next.y, hy) ?? county.floorAt(next.x, next.y, hy) ?? townFloor(next.x, next.y, hy) ?? world.terrainHeight(next.x, next.y);
      horse.groundY = horse.root.position.y;
      animateHorse(horse, delta, bestProgress > 0.0001, false, bestProgress / Math.max(delta, 0.001));
    }
  } else if (!mounted) animateHorse(horse, delta, false, false, 0);
}

function updateCamera(delta: number): void {
  if (!player) return;
  const indoors = Boolean(getPlayerInterior());
  const aiming = input.mouse.right;
  const scoped = aiming && Boolean(WEAPONS[stats.weapon]!.scoped);
  const targetFov = aiming ? (scoped ? 7.25 : 48) : indoors ? 68 : 58;
  const nextFov = THREE.MathUtils.damp(camera.fov, targetFov, aiming ? 8 : 10, delta);
  el('sniperScope').classList.toggle('hidden', !scoped);
  elements.crosshair.classList.toggle('hidden', scoped);
  if (Math.abs(camera.fov - nextFov) > 0.001) {
    camera.fov = nextFov;
    camera.updateProjectionMatrix();
  }
  if (aiming) {
    player.model.visible = false;
    if (firstPersonWeapon) firstPersonWeapon.visible = aiming;
    camera.position.copy(player.root.position).add(cameraPositionOffset.set(0, mounted ? 1.8 : 1.64, 0));
    camera.rotation.order = 'YXZ';
    camera.rotation.set(input.cameraPitch, input.cameraYaw, 0, 'YXZ');
    camera.updateMatrixWorld(true);
    if (firstPersonWeapon) {
      firstPersonWeapon.position.copy(camera.position);
      firstPersonWeapon.quaternion.copy(camera.quaternion);
      firstPersonWeapon.updateMatrixWorld(true);
    }
    const target = input.mouse.right || input.deadEye ? findTarget(true) : undefined;
    focusShotTarget = input.deadEye ? target?.enemy : undefined;
    elements.crosshair.classList.toggle('targeting', Boolean(target));
    updateSniperReticle(scoped, Boolean(target));
    return;
  }
  player.model.visible = true;
  if (firstPersonWeapon) firstPersonWeapon.visible = false;
  if (inspectHorse && (mounted || player.root.position.distanceTo(horse.root.position) > 18)) inspectHorse = false;
  const winterRide = winterActivities.currentRide;
  const distance = inspectHorse ? 4.4 : mounted ? 7.4 : winterRide === 'wolf-sled' ? 8 : winterRide === 'snowboard' ? 7.4 : 7.6;
  const height = inspectHorse ? 0.65 : mounted ? 1.1 : winterRide === 'wolf-sled' ? 1.5 : winterRide === 'snowboard' ? 1.35 : 1.05;
  cameraTarget.copy(inspectHorse ? horse.root.position : player.root.position)
    .add(cameraPositionOffset.set(0, inspectHorse ? 1.45 : mounted ? 1.55 : 1.35 - crouchBlend * 0.34, 0));
  movementForward.set(-Math.sin(input.cameraYaw), 0, -Math.cos(input.cameraYaw));
  movementRight.set(Math.cos(input.cameraYaw), 0, -Math.sin(input.cameraYaw));
  cameraDesired.copy(cameraTarget)
    .addScaledVector(movementForward, -distance * Math.cos(input.cameraPitch))
    .addScaledVector(movementRight, 0.25);
  cameraDesired.y += height - Math.sin(input.cameraPitch) * distance;
  const cameraPath = clearCameraPath(cameraTarget, cameraDesired);
  // Collision shortens the third-person boom but never changes viewpoint.
  if (cameraPath.blocked) camera.position.copy(cameraPath.position);
  else camera.position.lerp(cameraPath.position, Math.min(1, delta * 8));
  camera.lookAt(cameraTarget);
  camera.updateMatrixWorld(true);
  if (firstPersonWeapon) {
    firstPersonWeapon.position.copy(camera.position);
    firstPersonWeapon.quaternion.copy(camera.quaternion);
    firstPersonWeapon.updateMatrixWorld(true);
  }
  const target = input.mouse.right || input.deadEye ? findTarget(true) : undefined;
  focusShotTarget = input.deadEye ? target?.enemy : undefined;
  elements.crosshair.classList.toggle('targeting', Boolean(target));
  updateSniperReticle(scoped, Boolean(target));
}

function makeEnemyTracer(from: THREE.Vector3, to: THREE.Vector3): void {
  const geometry = new THREE.BufferGeometry().setFromPoints([from, to]);
  const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: '#f3b35f', transparent: true, opacity: 0.85 }));
  scene.add(line);
  window.setTimeout(() => { scene.remove(line); geometry.dispose(); (line.material as THREE.Material).dispose(); }, 95);
}

function updateEnemies(delta: number): void {
  if (!player) return;
  const slow = input.deadEye ? 0.25 : 1;
  for (const enemy of enemies) {
    if (enemy.dead || !enemy.root.visible) continue;
    const active = stats.bountyAccepted && !stats.bountyPaid;
    if (!active) {
      advanceActor(enemy, delta * 0.15, false, false);
      continue;
    }
    const difference = enemyDifference.copy(player.root.position).sub(enemy.root.position);
    const distance = difference.length();
    if (distance > 8) {
      difference.y = 0;
      difference.normalize();
      const speed = enemy.bounty ? 2.25 : 1.9;
      const next = resolveWorldPosition(
        enemy.root.position.x,
        enemy.root.position.z,
        enemy.root.position.x + difference.x * delta * slow * speed,
        enemy.root.position.z + difference.z * delta * slow * speed,
        0.42,
        enemy.root.position.y,
        resolvedHorsePosition,
      );
      enemy.root.position.x = next.x;
      enemy.root.position.z = next.y;
      enemy.root.position.y = world.terrainHeight(enemy.root.position.x, enemy.root.position.z);
      enemy.root.rotation.y = Math.atan2(difference.x, difference.z);
      advanceActor(enemy, delta * slow, true, false);
    } else advanceActor(enemy, delta * slow, false, false);
    enemy.cooldown -= delta * slow;
    if (distance < 20 && enemy.cooldown <= 0) {
      enemy.cooldown = 2.1 + Math.random() * 1.8;
      if (Math.random() < 0.62) {
        const from = enemy.root.position.clone().add(new THREE.Vector3(0, 1.4, 0));
        const to = player.root.position.clone().add(new THREE.Vector3(0, mounted ? 1.7 : 1.2, 0));
        makeEnemyTracer(from, to);
        damagePlayer(enemy.bounty ? 7 : 5);
      }
    }
  }
}

function updateTownfolk(delta: number): void {
  if (!player) return;
  const gangActive = stats.bountyAccepted && !stats.bountyPaid;
  let deputiesEngaged = false;
  for (const resident of townfolk) {
    if (!resident.deputy) {
      if (resident.play!==undefined) {
        const t=world.clockTime*.65+resident.play, p=resident.actor.root.position;
        p.x=resident.post.x+Math.sin(t)*.72; p.z=resident.post.z+Math.cos(t)*.52;
        p.y=world.terrainHeight(p.x,p.z);
        resident.actor.root.rotation.y=Math.atan2(Math.cos(t)*.72,-Math.sin(t)*.52);
        advanceActor(resident.actor,delta,true,false);
      } else advanceActor(resident.actor, delta, false, false);
      continue;
    }

    const officer = resident.actor;
    const officerPosition = officer.root.position;
    let threatEnemy: Enemy | undefined;
    let threatDistance = Infinity;
    if (gangActive) {
      for (const enemy of enemies) {
        if (enemy.dead || !enemy.root.visible) continue;
        const dx = enemy.root.position.x - officerPosition.x;
        const dz = enemy.root.position.z - officerPosition.z;
        const distance = Math.hypot(dx, dz);
        if (distance >= 58 || Math.hypot(enemy.root.position.x - townCenterX, enemy.root.position.z - townCenterZ) >= 105 || distance >= threatDistance) continue;
        threatEnemy = enemy;
        threatDistance = distance;
      }
    }

    if (threatEnemy) {
      deputiesEngaged = true;
      const enemy = threatEnemy;
      const distance = threatDistance;
      const dx = enemy.root.position.x - officerPosition.x;
      const dz = enemy.root.position.z - officerPosition.z;
      officer.root.rotation.y = Math.atan2(dx, dz);
      if (distance > 22) {
        const step = Math.min(delta * 3.0, distance - 20);
        townfolkDirection.set(dx / distance, dz / distance);
        const next = resolveWorldPosition(officerPosition.x, officerPosition.z, officerPosition.x + townfolkDirection.x * step, officerPosition.z + townfolkDirection.y * step, 0.42, officerPosition.y, resolvedHorsePosition);
        officerPosition.x = next.x;
        officerPosition.z = next.y;
        officerPosition.y = world.terrainHeight(next.x, next.y);
        advanceActor(officer, delta, step > 0.015, false);
      } else {
        advanceActor(officer, delta, false, false);
        resident.deputyCooldown -= delta;
        if (distance < 26 && resident.deputyCooldown <= 0) {
          resident.deputyCooldown = 1.45 + Math.random() * 0.75;
          const from = officerPosition.clone().add(new THREE.Vector3(0, 1.42, 0));
          const to = enemy.root.position.clone().add(new THREE.Vector3(0, 1.15, 0));
          const obstruction = firstShotObstruction(from, to);
          makeEnemyTracer(from, obstruction ?? to);
          if (!obstruction && Math.random() < 0.72) {
            enemy.health -= enemy.bounty ? 24 : 32;
            createImpact(scene, to, '#d78b62');
            if (enemy.health <= 0) {
              enemy.health = 0;
              enemy.dead = true;
              enemy.root.rotation.x = -Math.PI / 2;
              enemy.root.position.y = world.terrainHeight(enemy.root.position.x, enemy.root.position.z) + 0.1;
              enemy.mixer?.stopAllAction();
              deadSeeds.add(enemy.seed);
              stats.honor = Math.min(100, stats.honor + 1);
              saveGame();
            }
          }
        }
      }
    } else {
      resident.deputyCooldown = Math.max(0, resident.deputyCooldown - delta);
      advanceActor(officer, delta, false, false);
      // Let deputies return to their street posts after the threat has passed.
      const dx = resident.post.x - officerPosition.x;
      const dz = resident.post.z - officerPosition.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 0.45) {
        const step = Math.min(delta * 2.4, distance);
        const next = resolveWorldPosition(officerPosition.x, officerPosition.z, officerPosition.x + dx / distance * step, officerPosition.z + dz / distance * step, 0.42, officerPosition.y, resolvedHorsePosition);
        officerPosition.x = next.x;
        officerPosition.z = next.y;
        officerPosition.y = world.terrainHeight(next.x, next.y);
        officer.root.rotation.y = Math.atan2(dx, dz);
        advanceActor(officer, delta, step > 0.015, false);
      }
    }
  }
  if (deputiesEngaged && !deputiesCalledOut) {
    deputiesCalledOut = true;
    notify('The deputies have opened fire on the Red Wash riders!', 3.1);
  }
  if (!gangActive) deputiesCalledOut = false;
}

function toggleDeadEye(force?: boolean): void {
  input.deadEye = force ?? !input.deadEye;
  focusGrade.value = input.deadEye ? 1 : 0;
  document.body.classList.toggle('focus-mode', input.deadEye);
  if (input.deadEye) {
    const target = findTarget(true);
    focusShotTarget = target?.enemy;
    if (target) notify('A breath held. A sure mark.', 1.4);
    else notify('Breathe in. Find your mark.', 1.5);
  } else focusShotTarget = undefined;
}

function toggleEagleEye(): void {
  input.eagleEye = !input.eagleEye;
  document.body.classList.toggle('eagle-mode', input.eagleEye);
  if (input.eagleEye) notify(stats.bountyAccepted ? 'The trail leads north-east, into Red Wash Canyon.' : 'Nothing yet. Ask around town for a trail.', 2.4);
  else notify('The world settles back into its colors.', 1.5);
}

function tryDeadEyeMark(): void {
  if (!input.deadEye || !focusShotTarget || focusShotTarget.dead) {
    deadEyeMarker.classList.add('hidden');
    return;
  }
  const mark = deadEyeMarkPosition.copy(focusShotTarget.root.position);
  mark.y += 1.48;
  mark.project(camera);
  const left = (mark.x * 0.5 + 0.5) * window.innerWidth;
  const top = (-mark.y * 0.5 + 0.5) * window.innerHeight;
  deadEyeMarker.style.left = `${left}px`;
  deadEyeMarker.style.top = `${top}px`;
  deadEyeMarker.classList.remove('hidden');
}

function handleKeyDown(event: KeyboardEvent): void {
  const key = event.key.toLowerCase();
  if (!graphicsScreen.classList.contains('hidden')) {
    if (key === 'escape') { event.preventDefault(); closeGraphics(); }
    return;
  }
  if (cinematic.active) {
    event.preventDefault();
    if (key === ' ' || key === 'escape') cinematic.skip();
    return;
  }
  if (bedRest.active) { event.preventDefault(); return; }
  if (key === 'f3') {
    event.preventDefault();
    performanceOverlay.style.display = performanceOverlay.style.display === 'none' ? 'block' : 'none';
    return;
  }
  if (serviceOpen) {
    if (key === 'escape') closeService();
    return;
  }
  if (event.repeat && (key === 'tab' || key === 'escape')) return;
  if (key === 'tab') {
    event.preventDefault();
    weaponWheelOpen = !weaponWheelOpen;
    input.keys.clear(); input.mouse.left = false;
    document.body.classList.toggle('weapon-wheel-open', weaponWheelOpen);
    if (weaponWheelOpen) document.exitPointerLock?.();
    else requestPointerLock();
    return;
  }
  if (weaponWheelOpen) {
    if (key === 'escape') { weaponWheelOpen = false; document.body.classList.remove('weapon-wheel-open'); }
    return;
  }
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) event.preventDefault();
  input.keys.add(key);
  if (event.repeat) return;
  if (key === ' ' && started && !paused && !mapOpen && player && !winterActivities.active && !stationBoats.active && !railway.seated && !railway.aboard && !county.riding && !bedRest.active && jumpHeight === 0 && jumpVelocity === 0) {
    if (swimming) { swimming = false; swimExitLock = 0.8; jumpVelocity = 5; return; }
    jumpVelocity = 9.2;
    return;
  }
  if (key === 'escape') {
    if (mapOpen) toggleMap();
    else if (paused) resumeRide();
    else showPause();
  } else if (key === 'm') toggleMap();
  else if (key === 'e') interact();
  else if (key === 'j' && started && !paused && !mapOpen && !railway.aboard && !county.riding && !event.repeat) openWildlife('journal');
  else if (key === 'i' && started && !paused && !mapOpen && !event.repeat) openInventory();
  else if (key === 'r') reload();
  else if (key === 'q') toggleDeadEye();
  else if ((key === 'f' || key === 'g') && started && !paused && !mapOpen && player && !railway.aboard) skills.press(key, player.root.position, horse.root.position, mounted);
  else if (key === 'v') toggleEagleEye();
  else if (key === 't' && winterActivities.currentRide === 'wolf-sled') {
    const count = winterActivities.toggleSledTeam();
    notify(`Wolf team changed to ${count} animals.`, 2.2);
  }
  else if (key === '1' || key === '2' || key === '3') setWeapon(Number(key) - 1);
  else if (key === '8') setWeapon(7);
  else if (key === '4' || key === 'z') useSupply('medicalKits');
  else if (key === '5' || key === 'x') useSupply('provisions');
  else if (key === '6') useSupply('tonics');
  else if (key === 'b' && player && !mounted) {
    inspectHorse = !inspectHorse && player.root.position.distanceTo(horse.root.position) < 18;
    notify(inspectHorse ? 'Horse view · move the mouse to orbit. B returns.' : 'Character view.', 2);
  }
  else if (key === 'h') {
    if (!mounted && player && Math.hypot(player.root.position.x - horse.root.position.x, player.root.position.z - horse.root.position.z) > 4) {
      horseCalled = true;
      notify('Your mare answers from somewhere close.', 1.9);
    } else if (!mounted) notify('Your mare is already close by.', 1.5);
  }
}

function handlePointerLock(): void {
  input.locked = document.pointerLockElement === renderer.domElement;
  if (!input.locked && started && !paused && !mapOpen && !serviceOpen && !bedRest.active && !cinematic.active) showPause();
}

function handleMouseMove(event: MouseEvent): void {
  if (bedRest.active || cinematic.active) return;
  let dx = 0, dy = 0;
  if (input.locked) {
    dx = event.movementX;
    dy = event.movementY;
  } else if (input.mouse.right) {
    dx = event.clientX - lastMouseX;
    dy = event.clientY - lastMouseY;
  }
  lastMouseX = event.clientX;
  lastMouseY = event.clientY;
  if (dx === 0 && dy === 0) return;
  input.cameraYaw = Math.atan2(Math.sin(input.cameraYaw - dx * 0.0021), Math.cos(input.cameraYaw - dx * 0.0021));
  input.cameraPitch = THREE.MathUtils.clamp(input.cameraPitch - dy * 0.00165, -0.35, 0.85);
}

function handleMouseDown(event: MouseEvent): void {
  if (!started || paused || mapOpen || serviceOpen || weaponWheelOpen || bedRest.active || cinematic.active) return;
  if (event.button === 2) {
    input.mouse.right = true;
    lastMouseX = event.clientX;
    lastMouseY = event.clientY;
    document.body.classList.add('aiming');
  }
  if (event.button === 0) {
    input.mouse.left = true;
    if (input.locked) shoot();
    else if (started && !paused && !mapOpen) requestPointerLock();
  }
}

function handleMouseUp(event: MouseEvent): void {
  if (event.button === 0) input.mouse.left = false;
  if (event.button === 2) {
    input.mouse.right = false;
    document.body.classList.remove('aiming');
  }
}

document.addEventListener('keydown', handleKeyDown);
document.addEventListener('keyup', (event) => input.keys.delete(event.key.toLowerCase()));
document.addEventListener('mousemove', handleMouseMove);
document.addEventListener('mousedown', handleMouseDown);
document.addEventListener('mouseup', handleMouseUp);
document.addEventListener('pointerlockchange', handlePointerLock);
document.addEventListener('contextmenu', (event) => event.preventDefault());
window.addEventListener('blur', () => { input.keys.clear(); input.mouse.left = false; input.mouse.right = false; });
document.querySelectorAll<HTMLButtonElement>('.weapon-slot').forEach((slot) => {
  slot.addEventListener('click', () => setWeapon(Number(slot.dataset.weapon)));
});
document.querySelectorAll<HTMLButtonElement>('.wheel-choice').forEach((slot) => {
  slot.addEventListener('click', () => setWeapon(Number(slot.dataset.wheelWeapon)));
});
document.querySelectorAll<HTMLButtonElement>('.supply-slot').forEach((slot) => {
  slot.addEventListener('click', () => {
    const item = slot.dataset.item as keyof typeof inventory | undefined;
    if (item && item in inventory) useSupply(item);
  });
});
el('startButton').addEventListener('click', beginRide);
el('resumeButton').addEventListener('click', resumeRide);
el('mapClose').addEventListener('click', toggleMap);

async function boot(): Promise<void> {
  try {
    const loadedActorModel = await loadActorModel();
    // The selected uploaded Dusty Trail cowboy is the one source of truth for
    // the playable character and the small set of animated male town actors.
    actorModel = loadedActorModel.playerAvatar ?? loadedActorModel;
  } catch (error) {
    console.error('Could not load the bundled frontier character model.', error);
    (el('startButton') as HTMLButtonElement).textContent = 'WORLD LOAD FAILED';
    el('gameLoadStatus').textContent = 'The character could not load. Refresh the page to try again.';
    return;
  }
  try {
    const [, , cinderwashBuildings, pineCreekBuildings] = await Promise.all([
      addNaturalTrees(scene).then((update) => { updateNaturalTreeLod = update; }),
      createHorse(scene, world).then((loaded) => { horse = loaded; }),
      addImportedFrontierAssets(scene, (x, z) => world.terrainHeight(x, z)),
      addImportedPineCreekAssets(scene, (x, z) => world.terrainHeight(x, z)),
      addImportedStagecoach(scene, (x, z) => world.terrainHeight(x, z)).then((wagon) => { wagonHorses.push(wagon); }),
    ]);
    buildImportedInteriors([...cinderwashBuildings, ...pineCreekBuildings]);
    void wildlife.loadRealisticModels().catch((error:unknown)=>console.error('Could not load the wildlife models.',error));
    const coat=horseCoats.find(c=>c.id===stable.equipped);
    if(coat) setHorseCoat(horse,coat.id);
    horsePaddocks=buildStablePaddocks(scene,horse);
    horsePaddocks.setActive(stable.equipped as HorseCoatId);
  } catch (error) {
    console.error('Could not load the bundled horse or tree models.', error);
    (el('startButton') as HTMLButtonElement).textContent = 'WORLD LOAD FAILED';
    el('gameLoadStatus').textContent = 'A horse or world asset could not load. Refresh the page to try again.';
    return;
  }
  player = createPlayer(actorModel);
  if (!actorModel.customAvatar) equipWardrobe(player, wardrobe.equipped);
  const storyActors = await createImportedStoryCharacters();
  for (const [index, name] of ['Samuel', 'Jonah', 'Silas'].entries()) {
    const actor = storyActors[index]!;
    scene.add(actor);
    storyCast.set(name, actor);
  }
  setHeldWeapon(player, stats.weapon);
  refreshFirstPersonWeapon();
  // Start on the imported town's main street, with a small clearance above
  // the terrain so the first collision frame cannot clip the character below it.
  player.root.position.set(0, world.terrainHeight(0, 0) + 0.08, 0);
  player.root.rotation.y = Math.PI + input.cameraYaw;
  scene.add(player.root);
  // Uploaded male scans are the visible residents. The old procedural town
  // worker, schoolchild, and ranch-wife population is intentionally retired.
  townfolk = [];
  const placements = [
    { x: 118, z: -158, bounty: true, seed: 0.11 },
    { x: 138, z: -174, bounty: true, seed: 0.33 },
    { x: 102, z: -188, bounty: true, seed: 0.55 },
    { x: 146, z: -147, bounty: false, seed: 0.77 },
    { x: 89, z: -165, bounty: false, seed: 0.91 },
  ];
  enemies = placements.map(({ x, z, bounty, seed }) => {
    const enemy = createEnemy(actorModel, new THREE.Vector3(x, world.terrainHeight(x, z), z), bounty, seed);
    if (deadSeeds.has(seed)) {
      enemy.dead = true;
      enemy.health = 0;
      enemy.root.rotation.x = -Math.PI / 2;
      enemy.root.position.y = world.terrainHeight(x, z) + 0.1;
      enemy.mixer?.stopAllAction();
    }
    scene.add(enemy.root);
    return enemy;
  });
  staticMeshesMerged = batchStaticScene(scene, rangeTargets);
  collectShotBlockers();
  if (stats.bountyAccepted && !stats.bountyPaid) bountyMarker.visible = true;
  if (stats.bountyPaid) boardMarker.visible = false;
  if (!testFundsGranted) {
    stats.cash += 200000;
    testFundsGranted = true;
    saveGame();
    notify('Test funds added: $200,000.', 5);
  }
  drawHud();
  gameReady = true;
  const startButton = el('startButton') as HTMLButtonElement;
  startButton.disabled = false;
  startButton.innerHTML = 'RIDE OUT <span>↗</span>';
  el('gameLoadStatus').textContent = 'The frontier is ready.';
  clock.start();
  renderer.setAnimationLoop(renderFrame);
}

function renderFrame(): void {
  const frameNow = performance.now();
  if (graphics.fpsLimit > 0 && lastPresentedAt > 0 && frameNow - lastPresentedAt < 1000 / graphics.fpsLimit) return;
  lastPresentedAt = frameNow;
  const measuredDelta = clock.getDelta();
  const realDelta = Math.min(measuredDelta, 0.05);
  if (measuredDelta > 0.25) {
    fpsFrameCount = 0;
    fpsSampleTime = 0;
    slowPerformanceTime = 0;
    stablePerformanceTime = 0;
  } else {
    fpsFrameCount += 1;
    fpsSampleTime += measuredDelta;
  }
  if (fpsSampleTime >= 1) {
    const fps = fpsFrameCount / fpsSampleTime;
    const renderSize = engine.getRenderSize();
    pendingPerfText = `FPS ${fps.toFixed(0)} · ${(1000 / fps).toFixed(1)} ms · ${renderSize.width}×${renderSize.height}`;
    if (fps < 55) {
      slowPerformanceTime += fpsSampleTime;
      stablePerformanceTime = 0;
      if (graphics.adaptive && slowPerformanceTime >= 1.5 && renderScale > engine.getMinimumRenderScale() + 0.01) {
        renderScale = engine.setRenderScale(renderScale * 0.9);
        graphics.scale = Math.round(renderScale / engine.getMaximumRenderScale() * 100);
        graphicsControls.scale.value = String(graphics.scale);
        graphicsControls.scaleValue.textContent = `${graphics.scale}%`;
        slowPerformanceTime = 0;
      }
    } else {
      slowPerformanceTime = 0;
      if (fps >= 58) {
        stablePerformanceTime += fpsSampleTime;
        if (graphics.adaptive && stablePerformanceTime >= 10 && renderScale < engine.getMaximumRenderScale()) {
          renderScale = engine.setRenderScale(renderScale * 1.025);
          graphics.scale = Math.round(renderScale / engine.getMaximumRenderScale() * 100);
          graphicsControls.scale.value = String(graphics.scale);
          graphicsControls.scaleValue.textContent = `${graphics.scale}%`;
          stablePerformanceTime = 0;
        }
      } else stablePerformanceTime = 0;
    }
    fpsFrameCount = 0;
    fpsSampleTime = 0;
  }
  const gameplayDelta = paused || mapOpen || serviceOpen || weaponWheelOpen || bedRest.active || cinematic.active || !started ? 0 : realDelta;
  textureFilterRefresh += realDelta;
  if (textureFilterRefresh > 5) { refreshTextureFiltering(true); textureFilterRefresh = 0; }
  const delta = gameplayDelta;
  if (player && delta > 0) skills.tick(delta, player.root.position, mounted, ['w', 'a', 's', 'd'].some((k) => input.keys.has(k)));
  horsePaddocks?.tick(delta);
  if (fortifiedTime > 0) {
    fortifiedTime = Math.max(0, fortifiedTime - realDelta);
    const badge = el('fortifiedCore');
    badge.classList.toggle('hidden', fortifiedTime <= 0);
    badge.textContent = `GOLD CORES · ${Math.floor(fortifiedTime / 60)}:${String(Math.ceil(fortifiedTime % 60)).padStart(2, '0')}`;
    document.body.classList.toggle('fortified-camp', fortifiedTime > 0);
  }
  shotCooldown = Math.max(0, shotCooldown - delta);
  reloadTime = Math.max(0, reloadTime - delta);
  if (started && !paused && !mapOpen && input.mouse.left) shoot();
  const headingBefore = player?.root.rotation.y ?? 0;
  railway.tick(delta, player);
  if (player && railway.aboard) input.cameraYaw += player.root.rotation.y - headingBefore;
  county.tick(delta, player);
  if (!bedRest.active && !cinematic.active) updatePlayer(delta);
  if (player) updateNaturalTreeLod(player.root.position);
  updateCalledHorse(delta);
  if (bedRest.active && player) {
    if (firstPersonWeapon) firstPersonWeapon.visible = false;
    const rest = bedRest.tick(player, realDelta, camera);
    if (rest.advance) {
      // The lighting cycle represents 24 game hours in 180 real seconds.
      world.clockTime += 45;
      if (campResting) {
        if (county.progress.room >= 0) county.progress.roomSeconds = Math.max(0, county.progress.roomSeconds - 45);
      } else county.progress.roomSeconds = Math.max(1, county.progress.roomSeconds - 45);
      stats.health = 100; stats.stamina = 100; stats.focus = 100;
      if (campResting) stats.wanted = Math.max(0, stats.wanted - 1);
    }
    if (rest.finished) {
      input.cameraYaw = -Math.PI / 2; input.cameraPitch = 0.1;
      notify(campResting ? 'Six hours later, you step out of the tent, rested.' : 'Slept 6 hours. You feel rested.', 3);
      campResting = false; document.body.classList.remove('camp-resting'); saveGame(); drawHud();
    }
  } else if (cinematic.active) {
    if (player) player.model.visible = true;
    if (firstPersonWeapon) firstPersonWeapon.visible = false;
    cinematic.tick(realDelta, camera);
  } else updateCamera(Math.max(realDelta, 0.001));
  if (player) {
    winterActivities.updateEnvironment(realDelta, player.root.position);
  }
  if (player) {
    wildlife.tick(delta,player.root.position,railway.wildlifeTrainPosition,railway.wildlifeTrainMoving);
    uploadedFrontierAssets.update(player.root.position, delta);
  }
  garden.tick(delta);
  updateStoryWorld();
  updateTownfolk(delta);
  updateEnemies(delta);
  tryDeadEyeMark();
  physics.step(input.deadEye ? delta * 0.25 : delta);
  world.clockTime += realDelta;
  lighting.update(world.clockTime, player?.root.position);
  setWaterTime(scene, world.clockTime);
  tickSettlement(scene, world.clockTime);
  interiorDesign.tick(player?.root.position ?? camera.position);
  pointLightBudget.update(player?.root.position ?? camera.position, realDelta);
  uiRefreshTime += realDelta;
  if (uiRefreshTime >= 0.1) {
    uiRefreshTime %= 0.1;
    if (player) {
      bountyMarker.visible = stats.bountyAccepted && !stats.bountyPaid;
      updateContractMarkers();
      const activeContract = sideContractProgress.findIndex((status) => status === 1 || status === 2);
      const wantsBoard = !stats.bountyAccepted || (!stats.bountyPaid && enemies.filter((enemy) => enemy.bounty && enemy.dead).length >= 3)
        || (stats.bountyPaid && (activeContract < 0 || sideContractProgress[activeContract] === 2));
      boardMarker.visible = wantsBoard && Math.hypot(player.root.position.x - world.boardPosition.x, player.root.position.z - world.boardPosition.z) > 15;
      updatePrompt();
    }
    drawHud();
  }
  if (messageTime > 0) {
    messageTime -= realDelta;
    if (messageTime <= 0) elements.message.classList.add('hidden');
  }
  autosaveTime += realDelta;
  if (autosaveTime > 24) { saveGame(); autosaveTime = 0; }
  renderer.info.reset();
  engine.render();
  renderOutfitPreview(realDelta);
  if (pendingPerfText) {
    performanceOverlay.textContent = `${pendingPerfText} · ${renderer.info.render.calls} calls · ${(renderer.info.render.triangles / 1000).toFixed(0)}k tris · ${staticMeshesMerged} batched`;
    pendingPerfText = '';
  }
  renderer.info.reset();
}

void boot();
