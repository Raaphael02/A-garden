/**
 * Ökosystem-Simulation (Paket B): reine, deterministische Logik-Module.
 * Verbraucher: growthEngine (Myzel-Transfer + Bodenfaktoren),
 * FlowerPlant3D (räumliches Windfeld). Übrige Module sind getestete
 * APIs für Wetter-/Wildlife-/Render-Schichten.
 */
export * from './myceliumNetwork';
export * from './microclimate';
export * from './soilWater';
export * from './windField';
export * from './eventChains';
export * from './cosmicEvents';
export * from './selfOrganization';
export * from './migrationPopulation';
