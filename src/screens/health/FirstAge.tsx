// "Build your first Pulse Age" (docs/onboarding.md, Baro's Age checklist): in place of Pace of Aging until the first
// Pulse Age exists, what it is waiting for: five of its factors, which for someone with a band alone means 14 worn days.
// Body fat, the one factor a person can log, is asked for here.
import { View } from "react-native";
import { Check, ChevronRight, Circle } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { MIN_FACTORS, MIN_WORN_DAYS } from "@/core/engine/pulseAge";
import type { HealthspanVM } from "@/queries/types";
import { Icon } from "@/ui/Icon";
import { Press } from "@/ui/Press";
import { CAPTION } from "@/ui/metrics/primitives";
import { SectionShell } from "@/ui/shells/SectionShell";
import { Text } from "@/ui/Text";
import { push } from "@/ui/navigate";

const GROUPS = ["sleep", "strain", "fitness"] as const;

function Row({ done, title, detail, onPress }: { done: boolean; title: string; detail: string; onPress?: () => void }) {
  const { t } = useTranslation("health");
  const body = (
    <>
      <Icon icon={done ? Check : Circle} size={18} tone={done ? "optimal" : "muted-foreground"} strokeWidth={2} />
      <View className="min-w-0 flex-1">
        <Text className="text-[15px] font-semibold leading-5">{title}</Text>
        <Text className={CAPTION}>{detail}</Text>
      </View>
      {onPress && <Icon icon={ChevronRight} size={18} tone="muted-foreground" />}
    </>
  );
  return onPress ? (
    <Press activeOpacity={0.7} accessibilityRole="button" onPress={onPress} className="min-h-11 flex-row items-center gap-3">
      {body}
    </Press>
  ) : (
    <View accessibilityLabel={t(done ? "firstAge.rowAriaDone" : "firstAge.rowAria", { title, detail })} className="min-h-11 flex-row items-center gap-3">
      {body}
    </View>
  );
}

export function FirstAge({ vm }: { vm: HealthspanVM }) {
  const { t } = useTranslation("health");
  const known = new Set(vm.known);
  return (
    <SectionShell variant="card" title={t("firstAge.title")} info={false}>
      <View className="gap-2">
        <Row done={known.size >= MIN_FACTORS} title={t("firstAge.recordedDays")} detail={t("firstAge.measuresReady", { ready: Math.min(known.size, MIN_FACTORS), total: MIN_FACTORS })} />
        <Row done={vm.wornDays >= MIN_WORN_DAYS} title={t("firstAge.wornDays")} detail={t("firstAge.daysOf", { done: Math.min(vm.wornDays, MIN_WORN_DAYS), total: MIN_WORN_DAYS })} />
        {GROUPS.map((group) => {
          const all = vm.contributors.filter((c) => c.group === group);
          if (!all.length) return null;
          const ready = all.filter((c) => known.has(c.key)).length;
          return <Row key={group} done={ready === all.length} title={t(`group.${group}`)} detail={t("firstAge.measuresReady", { ready, total: all.length })} />;
        })}
        {!known.has("leanMass") && <Row done={false} title={t("firstAge.bodyFat")} detail={t("firstAge.bodyFatHint")} onPress={() => push("/log?kind=weight")} />}
      </View>
    </SectionShell>
  );
}
