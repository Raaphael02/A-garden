/**
 * Der frühere fast weiße Teleport-Übergang („Sanfter Übergang …" auf
 * #efeadd, fest zeitgesteuert) ist durch den Garten-Ladebildschirm
 * ersetzt: GardenLoadingScreen zeigt dieselbe märchenhafte Kulisse
 * wie beim Erststart, mit echtem Meilenstein-Fortschritt, und gibt
 * die neue Welt erst frei, wenn Weltmodul und erste Frames bereit
 * sind (Orchestrierung: useGardenLoadingController, Zustand:
 * state/loadingStore).
 *
 * Diese Datei bleibt als Kompatibilitäts-Re-Export bestehen; gemountet
 * wird die Ansicht einmalig in App.tsx.
 */
export { GardenLoadingScreen as TeleportTransitionOverlay } from './GardenLoadingScreen';
