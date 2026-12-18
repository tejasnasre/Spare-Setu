import { useState } from "react";
import { View } from "react-native";
import { useAppTheme } from "@/theme";
import { Badge, Button, Card, Icon, Notice, Text } from "@/components/ui";
import { useExplainSubstitute, useRequestSubstitutes } from "@/lib/queries";
import { km, num } from "@/lib/format";
import { translate, useTranslation, type TranslationKey } from "@/lib/i18n";
import type { SubstituteCheck, SubstituteComparison } from "@/lib/types";

/** Localized label for a seal family ("2RS" | "ZZ" | "open"). */
export const sealLabel = (seal: string) => translate(`substitutes.seal_${seal}` as TranslationKey);

/** Plain-language seal difference derived from the rule comparison (never from AI). */
export function sealExplanation(c: SubstituteComparison, tr: ReturnType<typeof useTranslation>): string {
  if (!c.seal.compatible) return tr("substitutes.sealIncompatible", { seal: sealLabel(c.seal.requested) });
  if (c.seal.matches) return tr("substitutes.sealSame", { seal: sealLabel(c.seal.candidate) });
  if (c.seal.requested === "2RS" && c.seal.candidate === "ZZ") return tr("substitutes.sealWarning");
  if (c.seal.requested === "open" && c.seal.candidate === "ZZ") return tr("substitutes.sealUpgradeShield");
  if (c.seal.requested === "open" && c.seal.candidate === "2RS") return tr("substitutes.sealUpgradeSealed");
  return tr("substitutes.sealBetter");
}

/** Warning text for a substitute quote, built from the verified rule check. */
export function substituteWarning(check: SubstituteCheck, tr: ReturnType<typeof useTranslation>): string | null {
  const c = check.comparison;
  if (c) {
    if (!c.boreMm.matches || !c.odMm.matches || !c.widthMm.matches || !c.seal.compatible) return tr("substitutes.warningMismatch");
    if (c.seal.requested === "2RS" && c.seal.candidate === "ZZ") return tr("substitutes.warningShield");
    return null;
  }
  return check.requiresApproval ? tr("substitutes.warningEquivalent") : null;
}

/** Required-vs-substitute comparison table for bore, outer diameter, width and seal. */
export function SubstituteComparisonRows({ comparison }: { comparison: SubstituteComparison }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const rows: { label: string; required: string; substitute: string; status: "ok" | "warn" | "bad" }[] = [
    {
      label: tr("substitutes.bore"),
      required: `${num(comparison.boreMm.requested)} mm`,
      substitute: `${num(comparison.boreMm.candidate)} mm`,
      status: comparison.boreMm.matches ? "ok" : "bad",
    },
    {
      label: tr("substitutes.od"),
      required: `${num(comparison.odMm.requested)} mm`,
      substitute: `${num(comparison.odMm.candidate)} mm`,
      status: comparison.odMm.matches ? "ok" : "bad",
    },
    {
      label: tr("substitutes.width"),
      required: `${num(comparison.widthMm.requested)} mm`,
      substitute: `${num(comparison.widthMm.candidate)} mm`,
      status: comparison.widthMm.matches ? "ok" : "bad",
    },
    {
      label: tr("substitutes.seal"),
      required: sealLabel(comparison.seal.requested),
      substitute: sealLabel(comparison.seal.candidate),
      status: !comparison.seal.compatible ? "bad" : comparison.seal.matches ? "ok" : "warn",
    },
  ];
  return (
    <View style={{ gap: t.spacing.xxs }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
        <View style={{ flex: 1.15 }} />
        <Text variant="caption" color="muted" style={{ flex: 1, fontWeight: "600" }}>
          {tr("substitutes.colRequired")}
        </Text>
        <Text variant="caption" color="muted" style={{ flex: 1.2, fontWeight: "600" }}>
          {tr("substitutes.colSubstitute")}
        </Text>
        <View style={{ width: 18 }} />
      </View>
      {rows.map((r) => {
        const icon = r.status === "ok" ? "check" : r.status === "warn" ? "warning" : "close";
        const color = r.status === "ok" ? "success" : r.status === "warn" ? "warning" : "danger";
        return (
          <View key={r.label} style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
            <Text variant="caption" color="muted" style={{ flex: 1.15 }}>
              {r.label}
            </Text>
            <Text variant="caption" color="muted" style={{ flex: 1 }}>
              {r.required}
            </Text>
            <Text variant="caption" style={{ flex: 1.2, fontWeight: "600" }}>
              {r.substitute}
            </Text>
            <View style={{ width: 18, alignItems: "center" }}>
              <Icon name={icon} size={15} color={color} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

/**
 * Buyer request detail card: rule-checked bearing substitutes with a comparison
 * card, nearby stock and an optional AI explanation of an already-verified match.
 */
export function SubstituteFinderCard({ requestId }: { requestId: string }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const q = useRequestSubstitutes(requestId);
  const explain = useExplainSubstitute();
  const [ai, setAi] = useState<{ partNumber: string; text: string } | null>(null);
  const [aiError, setAiError] = useState<{ partNumber: string; message: string } | null>(null);

  const res = q.data;
  if (!res?.found || !res.requested) return null;
  if (!res.alternatives.length && !res.requested.exactInStockNearby) return null;
  const req = res.requested;

  async function askAi(partNumber: string) {
    setAi(null);
    setAiError(null);
    try {
      const r = await explain.mutateAsync({ requestId, partNumber });
      setAi({ partNumber, text: r.explanation });
    } catch (e) {
      setAiError({ partNumber, message: e instanceof Error ? e.message : tr("substitutes.aiFailed") });
    }
  }

  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: t.spacing.sm }}>
        <Text variant="heading" style={{ flex: 1 }}>
          {tr("substitutes.title")}
        </Text>
        <Badge label={tr("substitutes.ruleChecked")} tone="success" />
      </View>
      <Text color="muted">
        {tr(req.partNumber ? "substitutes.required" : "substitutes.requiredNoPartNumber", {
          partNumber: req.partNumber ?? req.designation,
          dims: tr("substitutes.dims", { bore: num(req.boreMm), od: num(req.odMm), width: num(req.widthMm) }),
          seal: sealLabel(req.seal),
        })}
      </Text>
      {req.exactInStockNearby ? <Notice tone="success" title={tr("substitutes.exactInStock")} /> : null}
      <Text variant="caption" color="muted">
        {tr("substitutes.disclaimer")}
      </Text>

      {res.alternatives.map((alt) => {
        const warning = substituteWarning(
          {
            requiresApproval: true,
            verified: alt.verified,
            comparison: alt.comparison,
            why: alt.why,
            warning: alt.warning,
          },
          tr,
        );
        const explaining = explain.isPending && explain.variables?.partNumber === alt.partNumber;
        return (
          <View
            key={alt.partNumber}
            style={{
              gap: t.spacing.xs,
              paddingTop: t.spacing.sm,
              borderTopWidth: 1,
              borderColor: t.colors.divider,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: t.spacing.sm }}>
              <Text variant="label" style={{ fontWeight: "600" }}>
                {alt.partNumber}
              </Text>
              {alt.brand ? (
                <Text variant="caption" color="muted">
                  {alt.brand}
                </Text>
              ) : null}
              <Badge label={tr(`substitutes.match_${alt.matchType}` as TranslationKey)} />
              {alt.verified ? <Badge label={tr("substitutes.verified")} tone="success" /> : null}
            </View>
            <Text variant="caption" color="muted" style={{ fontWeight: "600" }}>
              {tr("substitutes.whyTitle")}
            </Text>
            <SubstituteComparisonRows comparison={alt.comparison} />
            <Text variant="caption" color="muted">
              {sealExplanation(alt.comparison, tr)}
            </Text>
            {warning ? (
              <Notice tone="warning" title={tr("substitutes.warningTitle")}>
                {warning}
              </Notice>
            ) : null}
            {alt.stock.length > 0 ? (
              <View style={{ gap: t.spacing.xxs }}>
                <Text variant="caption" color="successForeground" style={{ fontWeight: "600" }}>
                  {tr("substitutes.inStockNearby")}
                </Text>
                {alt.stock.map((s) => (
                  <Text key={s.itemId} variant="caption" color="muted">
                    {tr("substitutes.inStockLine", { seller: s.sellerName, available: num(s.available), distance: km(s.distanceKm) })}
                  </Text>
                ))}
              </View>
            ) : (
              <Text variant="caption" color="muted">
                {tr("substitutes.notInStock")}
              </Text>
            )}
            <Button
              title={tr("substitutes.explainAi")}
              variant="ghost"
              size="sm"
              loading={explaining}
              onPress={() => void askAi(alt.partNumber)}
              style={{ alignSelf: "flex-start" }}
            />
            {ai?.partNumber === alt.partNumber ? (
              <View style={{ gap: t.spacing.xxs }}>
                <Text variant="caption" color="muted" style={{ fontWeight: "600" }}>
                  {tr("substitutes.aiExplanation")}
                </Text>
                <Text>{ai.text}</Text>
              </View>
            ) : null}
            {aiError?.partNumber === alt.partNumber ? (
              <Notice tone="warning" title={tr("substitutes.aiFailed")}>
                {aiError.message}
              </Notice>
            ) : null}
          </View>
        );
      })}
    </Card>
  );
}
