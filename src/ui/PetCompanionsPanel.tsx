import { useState } from 'react';
import {
  Bell,
  Droplets,
  Heart,
  Plus,
  Sparkles,
  Trash2,
  Utensils,
  Volume2,
} from 'lucide-react';
import { playPetSound } from '../audio/gentleSounds';
import { useGameStore } from '../state/useGameStore';
import type {
  CompanionPetType,
  PetCompanionRecord,
  PetEggRecord,
  PetGrowthStage,
} from '../storage/personalContentSchema';
import type { AreaId } from '../storage/saveSchema';
import { GARDEN_AREAS_LIST, getGardenArea } from '../world/areasCatalog';
import {
  MAX_PET_COMPANIONS,
  getPetFamilyRelations,
} from '../world/petBreeding';
import {
  PET_PERSONALITY_LIST,
  PET_SPECIES_LIST,
  PET_SPECIES_MAP,
  resolvePetPersonality,
  type PetPersonalityId,
} from '../world/petCatalog';

const GROWTH_STAGE_LABELS: Record<PetGrowthStage, string> = {
  juvenile: 'Jungtier',
  adolescent: 'Heranwachsend',
  adult: 'Ausgewachsen',
};

// Siehe GardenPetsLayer: stabile Leer-Arrays statt `?? []` im
// Selektor (sonst React-Endlosschleife bei fehlendem Feld).
const EMPTY_PET_COMPANIONS: PetCompanionRecord[] = [];
const EMPTY_PET_EGGS: PetEggRecord[] = [];

export function PetCompanionsPanel() {
  const currentArea = useGameStore((s) => s.currentArea);
  const areaBowlLevels = useGameStore(
    (s) => s.gardenSave.areaBowlLevels?.[currentArea],
  );
  const companions = useGameStore(
    (s) => s.personalContent.petCompanions ?? EMPTY_PET_COMPANIONS,
  );
  const petEggs = useGameStore((s) => s.personalContent.petEggs ?? EMPTY_PET_EGGS);
  const addPetCompanion = useGameStore((s) => s.addPetCompanion);
  const updatePetCompanion = useGameStore((s) => s.updatePetCompanion);
  const deletePetCompanion = useGameStore((s) => s.deletePetCompanion);
  const feedPetCompanion = useGameStore((s) => s.feedPetCompanion);
  const refillAreaBowls = useGameStore((s) => s.refillAreaBowls);
  const callPetsToVanessa = useGameStore((s) => s.callPetsToVanessa);
  const closeJournal = useGameStore((s) => s.closeJournal);

  const foodPct = Math.round((areaBowlLevels?.food ?? 0.9) * 100);
  const waterPct = Math.round((areaBowlLevels?.water ?? 0.9) * 100);
  const areaName = getGardenArea(currentArea).shortName;

  const [newType, setNewType] = useState<CompanionPetType>('cat');
  const [newName, setNewName] = useState('');
  const [newPersonality, setNewPersonality] =
    useState<PetPersonalityId>('cozy');
  const [newHomeArea, setNewHomeArea] = useState<AreaId | 'all'>('all');

  const handleTypeSelect = (type: CompanionPetType) => {
    setNewType(type);
    setNewPersonality(PET_SPECIES_MAP[type].defaultPersonalityId);
    playPetSound(type, 'call');
  };

  const handleAddCompanion = (e: React.FormEvent) => {
    e.preventDefault();
    const species = PET_SPECIES_MAP[newType];
    addPetCompanion({
      type: newType,
      name: newName.trim() || species.defaultName,
      personalityId: newPersonality,
      homeAreaId: newHomeArea,
    });
    setNewName('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h3 className="text-sm font-semibold text-[#26332b]">
            Tierische Gartenbegleiter
          </h3>
          <p className="mt-0.5 text-xs text-[#4a5d51]">
            Alle Begleiter erkunden den Garten gemeinsam, ruhen in der Sonne und freuen sich über Streicheleinheiten.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            callPetsToVanessa();
            closeJournal();
          }}
          className="flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#c99b4d]/45 bg-[#fbf4e3] px-3.5 py-2 text-xs font-medium text-[#7c561c] transition-colors hover:bg-[#f4e8ca]"
        >
          <Bell className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Alle rufen</span>
        </button>
      </div>

      {/* Feeding & Water Bowl Station for current area */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#26332b]/10 bg-[#f7f4ec] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-4 text-xs text-[#26332b]">
          <span className="font-semibold text-[#1f2e24]">
            Futterplatz ({areaName})
          </span>
          <span className="flex items-center gap-1.5 tabular-nums text-[#6c4f2b]">
            <Utensils className="h-3.5 w-3.5 text-[#a97236]" aria-hidden="true" />
            Futter {foodPct}%
          </span>
          <span className="flex items-center gap-1.5 tabular-nums text-[#2b5e68]">
            <Droplets className="h-3.5 w-3.5 text-[#4992a6]" aria-hidden="true" />
            Wasser {waterPct}%
          </span>
        </div>
        <button
          type="button"
          onClick={() => refillAreaBowls(currentArea, 'both')}
          className="min-h-[34px] rounded-xl bg-[#3b6b4c] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#31593f]"
        >
          Schalen auffüllen
        </button>
      </div>

      {petEggs.length > 0 && (
        <div className="rounded-2xl border border-[#c99b4d]/35 bg-[#fbf4e3] px-3.5 py-2.5 text-xs text-[#7c561c]">
          {petEggs.map((egg) => {
            const parents = egg.parentIds
              .map((id) => companions.find((c) => c.id === id)?.name)
              .filter(Boolean)
              .join(' & ');
            return (
              <p key={egg.id}>
                Entenei im Nest{parents ? ` von ${parents}` : ''} – wird
                gebrütet, das Küken schlüpft bald.
              </p>
            );
          })}
        </div>
      )}

      {/* Active companions */}
      <div className="space-y-2.5">
        {companions.length === 0 ? (
          <div className="rounded-2xl border border-[#26332b]/10 bg-[#fbfaf6] p-5 text-center">
            <p className="font-display text-base font-medium text-[#1f2e24]">
              Gerade ist kein Begleiter aktiv
            </p>
            <p className="mt-1 text-xs text-[#4a5d51]">
              Lade unten eines der fünf Gartentiere auf deine Wiese ein.
            </p>
          </div>
        ) : (
          companions.map((pet) => {
            const species = PET_SPECIES_MAP[pet.type];
            const personality = resolvePetPersonality(pet);
            const currentHome = pet.homeAreaId ?? 'all';
            const stage = pet.growthStage ?? 'adult';
            const hunger = Math.round(pet.hunger ?? 84);
            const thirst = Math.round(pet.thirst ?? 86);
            const energy = Math.round(pet.energy ?? 88);

            return (
              <div
                key={pet.id}
                className="rounded-2xl border border-[#26332b]/12 bg-[#fbfaf6] p-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={pet.name}
                        maxLength={28}
                        aria-label={`Name für ${species.label}`}
                        onChange={(e) =>
                          updatePetCompanion(pet.id, { name: e.target.value })
                        }
                        className="w-36 rounded-lg border border-[#26332b]/12 bg-white px-2.5 py-1 font-display text-sm font-semibold text-[#1f2e24] focus:border-[#3b6b4c] focus:outline-none"
                      />
                      <span className="rounded-lg bg-[#e6ece4] px-2 py-1 text-[11px] font-medium text-[#2f5a3e]">
                        {species.label}
                      </span>
                      <span className="rounded-lg bg-[#f3ede0] px-2 py-1 text-[11px] font-medium text-[#6f5732]">
                        {GROWTH_STAGE_LABELS[stage]}
                      </span>
                    </div>

                    <p className="text-[11px] leading-relaxed text-[#4a5d51]">
                      {species.description}
                    </p>

                    {(() => {
                      const family = getPetFamilyRelations(pet, companions);
                      const parts: string[] = [];
                      if (family.partner) parts.push(`Partner: ${family.partner.name}`);
                      if (family.parents.length > 0)
                        parts.push(
                          `Eltern: ${family.parents.map((p) => p.name).join(' & ')}`,
                        );
                      if (family.fullSiblings.length > 0)
                        parts.push(
                          `Geschwister: ${family.fullSiblings.map((p) => p.name).join(', ')}`,
                        );
                      if (family.halfSiblings.length > 0)
                        parts.push(
                          `Halbgeschwister: ${family.halfSiblings.map((p) => p.name).join(', ')}`,
                        );
                      if (family.children.length > 0)
                        parts.push(
                          `Kinder: ${family.children.map((p) => p.name).join(', ')}`,
                        );
                      if (parts.length === 0) return null;
                      return (
                        <p className="flex items-center gap-1.5 text-[11px] text-[#7c4a56]">
                          <Heart className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{parts.join(' · ')}</span>
                        </p>
                      );
                    })()}

                    <div className="grid grid-cols-3 gap-2 pt-0.5 text-[11px] text-[#3d4f43]">
                      <div>
                        <div className="flex justify-between tabular-nums">
                          <span>Hunger</span>
                          <span>{hunger}%</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#e4e1d6]">
                          <div
                            className="h-full rounded-full bg-[#b9833e]"
                            style={{ width: `${hunger}%` }}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between tabular-nums">
                          <span>Durst</span>
                          <span>{thirst}%</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#dce7ea]">
                          <div
                            className="h-full rounded-full bg-[#4b92a6]"
                            style={{ width: `${thirst}%` }}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between tabular-nums">
                          <span>Energie</span>
                          <span>{energy}%</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#dfe8df]">
                          <div
                            className="h-full rounded-full bg-[#528c5c]"
                            style={{ width: `${energy}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-medium text-[#4a5d51]">
                          Persönlichkeit
                        </span>
                        <select
                          value={personality.id}
                          onChange={(e) =>
                            updatePetCompanion(pet.id, {
                              personalityId: e.target.value as PetPersonalityId,
                            })
                          }
                          className="w-full rounded-lg border border-[#26332b]/12 bg-white px-2.5 py-1.5 text-xs text-[#1f2e24] focus:border-[#3b6b4c] focus:outline-none"
                        >
                          {PET_PERSONALITY_LIST.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block">
                        <span className="mb-1 block text-[11px] font-medium text-[#4a5d51]">
                          Aufenthalt
                        </span>
                        <select
                          value={currentHome}
                          onChange={(e) =>
                            updatePetCompanion(pet.id, {
                              homeAreaId: e.target.value as AreaId | 'all',
                            })
                          }
                          className="w-full rounded-lg border border-[#26332b]/12 bg-white px-2.5 py-1.5 text-xs text-[#1f2e24] focus:border-[#3b6b4c] focus:outline-none"
                        >
                          <option value="all">Überall (begleitet Vanessa)</option>
                          {GARDEN_AREAS_LIST.map((area) => (
                            <option key={area.id} value={area.id}>
                              Nur {area.shortName}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => feedPetCompanion(pet.id)}
                      aria-label={`${pet.name} füttern`}
                      title="Leckerbissen geben"
                      className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-xl text-[#9c692d] transition-colors hover:bg-[#f4ebd9]"
                    >
                      <Utensils className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => playPetSound(pet.type, 'pet')}
                      aria-label={`Stimme von ${pet.name} anhören`}
                      title="Stimme anhören"
                      className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-xl text-[#3b6b4c] transition-colors hover:bg-[#e4ede7]"
                    >
                      <Volume2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deletePetCompanion(pet.id)}
                      aria-label={`${pet.name} aus dem Garten nehmen`}
                      className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-xl text-[#7c6158] transition-colors hover:bg-[#f2e5e0]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add new companion form */}
      <form
        onSubmit={handleAddCompanion}
        className="space-y-3 rounded-2xl border border-[#26332b]/12 bg-[#fbfaf6] p-4"
      >
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#3b6b4c]" aria-hidden="true" />
          <h4 className="text-xs font-semibold text-[#1f2e24]">
            Neuen Begleiter einladen
          </h4>
        </div>

        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
          {PET_SPECIES_LIST.map((sp) => {
            const selected = newType === sp.type;
            return (
              <button
                key={sp.type}
                type="button"
                onClick={() => handleTypeSelect(sp.type)}
                className={`min-h-[38px] rounded-xl border px-2 py-1.5 text-xs font-medium transition-colors ${
                  selected
                    ? 'border-[#3b6b4c] bg-[#3b6b4c] text-white'
                    : 'border-[#26332b]/12 bg-white text-[#36473c] hover:bg-[#eceae2]'
                }`}
              >
                {sp.label}
              </button>
            );
          })}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-[#4a5d51]">
              Name
            </span>
            <input
              type="text"
              value={newName}
              maxLength={28}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={PET_SPECIES_MAP[newType].defaultName}
              className="w-full rounded-xl border border-[#26332b]/12 bg-white px-3 py-2 text-xs text-[#1f2e24] placeholder:text-[#869289] focus:border-[#3b6b4c] focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-[#4a5d51]">
              Persönlichkeit
            </span>
            <select
              value={newPersonality}
              onChange={(e) =>
                setNewPersonality(e.target.value as PetPersonalityId)
              }
              className="w-full rounded-xl border border-[#26332b]/12 bg-white px-2.5 py-2 text-xs text-[#1f2e24] focus:border-[#3b6b4c] focus:outline-none"
            >
              {PET_PERSONALITY_LIST.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-[#4a5d51]">
              Aufenthalt
            </span>
            <select
              value={newHomeArea}
              onChange={(e) =>
                setNewHomeArea(e.target.value as AreaId | 'all')
              }
              className="w-full rounded-xl border border-[#26332b]/12 bg-white px-2.5 py-2 text-xs text-[#1f2e24] focus:border-[#3b6b4c] focus:outline-none"
            >
              <option value="all">Überall</option>
              {GARDEN_AREAS_LIST.map((area) => (
                <option key={area.id} value={area.id}>
                  {area.shortName}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <p className="flex items-center gap-1.5 text-[11px] text-[#4a5d51]">
            <Heart className="h-3.5 w-3.5 text-[#b56767]" aria-hidden="true" />
            <span>
              {companions.length}/{MAX_PET_COMPANIONS} Begleiter
              {companions.length >= MAX_PET_COMPANIONS
                ? ' – der Garten ist voll.'
                : ' · Klicke ein Tier im Garten an oder drücke E zum Streicheln.'}
            </span>
          </p>

          <button
            type="submit"
            disabled={companions.length >= MAX_PET_COMPANIONS}
            className="flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#3b6b4c] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#31593f] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Einladen</span>
          </button>
        </div>
      </form>
    </div>
  );
}
