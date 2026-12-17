import { useEffect, useState } from "react";
import { View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useAppTheme } from "@/theme";
import { Badge, Button, Card, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { Loading } from "@/components/shop";
import { useImportInventory, useImportJob } from "@/lib/queries";
import { num } from "@/lib/format";
import { useTranslation, type TranslationKey } from "@/lib/i18n";
import type { ImportJob } from "@/lib/types";

const CSV_MIMES = ["text/csv", "text/comma-separated-values", "application/csv", "text/plain", "application/vnd.ms-excel"];
const MAX_BYTES = 5_000_000;

/**
 * Bulk stock intake: pick a CSV exported from Excel / Tally / Google Sheets, send its text to
 * `POST /v1/inventory/import`, then poll the job until it finishes and show row-level errors.
 */
export default function ImportStock() {
  const t = useAppTheme();
  const tr = useTranslation();
  const qc = useQueryClient();
  const run = useImportInventory();
  const [file, setFile] = useState<{ name: string; csv: string; rows: number; head: string } | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [initialJob, setInitialJob] = useState<ImportJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Polls only while the job is still running (see useImportJob's refetchInterval).
  const jobQ = useImportJob(jobId);
  const job = jobQ.data ?? initialJob;

  // Fresh stock once the job finishes (large imports run in the background).
  useEffect(() => {
    if (job?.status === "completed" || job?.status === "failed") void qc.invalidateQueries({ queryKey: ["inventory"] });
  }, [job, qc]);

  async function pick() {
    setError(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: CSV_MIMES, copyToCacheDirectory: true, multiple: false });
      if (res.canceled) return;
      const asset = res.assets[0];
      if (!asset) return;
      const csv = await new File(asset.uri).text();
      if (csv.length > MAX_BYTES) throw new Error(tr("import.tooLarge"));
      const lines = csv.split(/\r?\n/).filter((l) => l.trim().length > 0);
      setFile({ name: asset.name, csv, rows: Math.max(0, lines.length - 1), head: lines[0] ?? "" });
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("common.somethingWentWrong"));
    }
  }

  async function submit() {
    if (!file) return;
    setError(null);
    try {
      const j = await run.mutateAsync({ filename: file.name, csv: file.csv });
      setFile(null);
      setInitialJob(j);
      setJobId(j.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("common.somethingWentWrong"));
    }
  }

  function reset() {
    setJobId(null);
    setInitialJob(null);
    setFile(null);
    setError(null);
  }

  return (
    <Screen scroll header={<ScreenHeader title={tr("import.entry")} />} style={{ gap: t.spacing.lg }}>
      {error ? (
        <Notice tone="destructive" title={tr("import.couldntImport")}>
          {error}
        </Notice>
      ) : null}

      {job ? (
        <Card style={{ gap: t.spacing.md }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
            <Text variant="heading" numberOfLines={1} style={{ flex: 1 }}>
              {job.filename}
            </Text>
            <Badge
              label={tr(`import.status_${job.status}` as TranslationKey)}
              tone={job.status === "completed" ? "success" : job.status === "failed" ? "danger" : "warning"}
            />
          </View>

          {job.status === "processing" || job.status === "pending" ? (
            <View style={{ alignItems: "center", gap: t.spacing.sm, paddingVertical: t.spacing.lg }}>
              <Loading />
              <Text color="muted">{tr("import.runningBody")}</Text>
            </View>
          ) : (
            <>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
                <Badge label={tr("import.total", { count: num(job.totalRows) })} />
                <Badge label={tr("import.created", { count: num(job.createdRows) })} tone="success" />
                <Badge label={tr("import.updated", { count: num(job.updatedRows) })} tone="accent" />
                {job.failedRows > 0 && <Badge label={tr("import.failed", { count: num(job.failedRows) })} tone="danger" />}
              </View>
              {job.errors.length > 0 && (
                <View style={{ gap: t.spacing.xs }}>
                  <Text variant="label">{tr("import.rowErrors")}</Text>
                  {job.errors.slice(0, 50).map((e, i) => (
                    <Text key={i} variant="caption" color="muted">
                      {tr("import.rowLine", { row: num(e.row), message: e.message })}
                    </Text>
                  ))}
                  {job.errors.length > 50 && (
                    <Text variant="caption" color="muted">
                      {tr("import.moreErrors", { count: num(job.errors.length - 50) })}
                    </Text>
                  )}
                </View>
              )}
              <Button title={tr("import.viewStock")} onPress={() => router.back()} />
              <Button title={tr("import.another")} variant="secondary" onPress={reset} />
            </>
          )}
        </Card>
      ) : (
        <Card style={{ gap: t.spacing.md }}>
          <Text variant="heading">{tr("import.title")}</Text>
          <Text color="muted">{tr("import.intro")}</Text>
          <View style={{ gap: 2 }}>
            <Text variant="label">{tr("import.requiredColumns")}</Text>
            <Text variant="caption" color="muted">
              {tr("import.requiredBody")}
            </Text>
            <Text variant="label">{tr("import.optionalColumns")}</Text>
            <Text variant="caption" color="muted">
              {tr("import.optionalBody")}
            </Text>
          </View>
          <Button title={file ? tr("import.changeFile") : tr("import.chooseFile")} variant="secondary" onPress={() => void pick()} />
          {file && (
            <View style={{ gap: 2 }}>
              <Text variant="label" numberOfLines={1}>
                {file.name}
              </Text>
              <Text variant="caption" color="muted">
                {tr("import.detectedRows", { count: num(file.rows) })}
              </Text>
              <Text variant="caption" color="muted" numberOfLines={1}>
                {file.head}
              </Text>
            </View>
          )}
          <Button title={tr("import.start")} disabled={!file} loading={run.isPending} onPress={() => void submit()} />
          <Text variant="caption" color="muted">
            {tr("import.limitNote")}
          </Text>
        </Card>
      )}
    </Screen>
  );
}
