import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { CircleAlert } from "lucide-react-native";
import { DetailShell } from "@/ui/shells/DetailShell";
import { EmptyState } from "@/ui/shells/EmptyState";

/**
 * What a screen shows when its data could not be read and it has none to show (the web's (app)/error.tsx): one line and
 * a retry, `reload` from useScreen. With `title` it is a whole pushed page; without, the message alone, for a screen that
 * draws its own shell. A card inside another screen is left out instead. ScreenError.tsx is for a screen that throws
 * while it draws.
 */
export function LoadError({ title, reload }: { title?: string; reload: () => void }) {
  const { t } = useTranslation(["errors", "common"]);
  const message = (
    <View accessibilityRole="alert" className="pt-16">
      <EmptyState icon={CircleAlert} body={t("screen.load")} action={{ label: t("actions.tryAgain", { ns: "common" }), onClick: reload }} />
    </View>
  );
  return title === undefined ? message : <DetailShell title={title} primary={message} />;
}
