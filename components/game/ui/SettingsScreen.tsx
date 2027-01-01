"use client";

import { useState } from "react";
import { useAudioStore } from "../audio/useAudioStore";
import { useCameraStore } from "../camera/useCameraStore";
import { useCockpitFiles } from "../cockpit/useCockpitFiles";
import { useGraphicsStore } from "../graphics/useGraphicsStore";
import { useRadioStore } from "../radio/useRadioStore";
import { useControllerSettings } from "../stores/useControllerSettings";
import { useGameStore } from "../stores/useGameStore";
import { useKeyBindings } from "../stores/useKeyBindings";
import { useTransmissionSettings } from "../stores/useTransmissionSettings";
import { useWeatherStore } from "../weather/useWeatherStore";
import { ControllerTest } from "./ControllerTest";
import { KeyBindingsScreen } from "./KeyBindingsScreen";
import { MenuScreen } from "./MenuScreen";
import { RowList } from "./RowList";
import { SETTINGS_PAGES, settingsRows, type SettingsPage } from "./settingsRows";
import { useStage } from "./stage";
import { TouchEditor } from "./TouchEditor";
import { usePad } from "./usePad";
import { useTouch } from "./useTouch";

const LIST = SETTINGS_PAGES.map(id => ({ id, label: id }));
/** The page last looked at in this visit. */
let last: SettingsPage = "Driving";

/** The rows read the stores themselves; this draws them again when one changes. */
function useSettings() {
  useAudioStore();
  useCameraStore();
  useCockpitFiles();
  useGraphicsStore();
  useRadioStore();
  useControllerSettings();
  useKeyBindings();
  useTransmissionSettings();
  useWeatherStore();
  useGameStore(state => state.assistLevel);
  useGameStore(state => state.adaptiveTriggerActive);
}

/** All settings of the game, from Home and from pause. */
export function SettingsScreen({ onBack }: { onBack: () => void }) {
  useSettings();
  const [page, setPage] = useState(last), [deeper, setDeeper] = useState(false), [testing, setTesting] = useState(false), [arranging, setArranging] = useState(false), [binding, setBinding] = useState(false), [notice, setNotice] = useState(""), [from, setFrom] = useState<string>();
  const { rows, more } = settingsRows({ touch: useTouch(), pad: usePad(), road: useStage(state => state.stage === "drive"), test: () => { setFrom("Controller"); setTesting(true); }, arrange: () => { setFrom("Touch layout"); setArranging(true); }, keys: () => { setFrom("Keyboard"); setBinding(true); }, say: setNotice })[page];
  const go = (id: string) => {
    last = id as SettingsPage;
    setPage(last);
    setDeeper(false);
    setFrom(undefined);
    setNotice("");
  };
  if (testing) return <ControllerTest onClose={() => setTesting(false)} />;
  if (arranging) return <TouchEditor onClose={() => setArranging(false)} />;
  if (binding) return <KeyBindingsScreen onClose={() => setBinding(false)} />;
  const shown = deeper && more ? more.rows : more ? [...rows, { label: more.label, note: `${more.rows.length} settings`, help: `Less often needed: ${more.rows.slice(0, 3).map(({ label }) => label.toLowerCase()).join(", ")}${more.rows.length > 3 ? " and others" : ""}.`, run: () => setDeeper(true) }] : rows;
  return <MenuScreen title="Settings" about={deeper && more && `${page}, ${more.label.toLowerCase()}`} onBack={deeper ? () => { setFrom(more?.label); setDeeper(false); } : onBack} sections={{ label: "Settings pages", list: LIST, at: page, go }}>
    <RowList key={`${page} ${deeper}`} rows={shown} label={deeper && more ? `${page}, ${more.label}` : page} notice={notice} turned={() => setNotice("")} from={deeper ? undefined : from} />
  </MenuScreen>;
}
