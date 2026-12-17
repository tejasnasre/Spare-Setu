import { useState } from "react";
import { View } from "react-native";
import { useAppTheme } from "@/theme";
import { Badge, Button, Card, Chip, Input, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { ErrorBox, Loading } from "@/components/shop";
import { useBusinessProfile, useSubmitVerification, useUploadVerificationDocument, type VerificationDocument } from "@/lib/queries";
import { pickDocumentFromFiles, uploadMedia, type PickedFile } from "@/lib/media";
import { shortDate, verificationStatusLabel } from "@/lib/format";
import { useTranslation, type TranslationKey } from "@/lib/i18n";
import type { BusinessProfile } from "@/lib/types";

const docTypes = ["gst_certificate", "udyam_certificate", "pan_card", "shop_establishment", "factory_license", "cancelled_cheque", "other"] as const;
type DocType = (typeof docTypes)[number];

const docStatusTone = (status: string) => (status === "accepted" ? "success" : status === "rejected" ? "danger" : "warning") as "success" | "danger" | "warning";

/**
 * KYB: upload verification documents (ImageKit, private) and submit the business for review.
 * Documents are recorded with `POST /v1/businesses/me/documents`; the review itself is staff-side.
 */
export default function Verification() {
  const q = useBusinessProfile(true);

  if (q.isPending && !q.data)
    return (
      <Screen style={{ alignItems: "center", justifyContent: "center" }}>
        <Loading />
      </Screen>
    );
  if (q.error && !q.data)
    return (
      <Screen>
        <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
      </Screen>
    );

  const { profile, documents } = q.data;
  return <VerificationForm profile={profile} documents={documents} />;
}

function VerificationForm({ profile, documents }: { profile: BusinessProfile; documents: VerificationDocument[] }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const upload = useUploadVerificationDocument();
  const submit = useSubmitVerification();
  const [docType, setDocType] = useState<DocType>("gst_certificate");
  const [docNumber, setDocNumber] = useState("");
  const [file, setFile] = useState<PickedFile | null>(null);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<{ tone: "destructive" | "success" | "default"; title: string; body?: string } | null>(null);
  const status = profile.verificationStatus;
  const verified = status === "verified";
  const pending = status === "pending";
  const numberNeeded = docType !== "gst_certificate";

  async function pick() {
    setNotice(null);
    try {
      const picked = await pickDocumentFromFiles();
      if (picked) setFile(picked);
    } catch (e) {
      setNotice({ tone: "destructive", title: tr("verification.couldntPick"), body: e instanceof Error ? e.message : undefined });
    }
  }

  async function uploadDocument() {
    if (!file) return;
    setNotice(null);
    setUploading(true);
    try {
      const media = await uploadMedia(file, "verification_doc");
      await upload.mutateAsync({ documentType: docType, documentNumber: docNumber.trim() || undefined, mediaId: media.id });
      setFile(null);
      setDocNumber("");
      setNotice({ tone: "success", title: tr("verification.uploaded") });
    } catch (e) {
      setNotice({ tone: "destructive", title: tr("verification.couldntUpload"), body: e instanceof Error ? e.message : undefined });
    } finally {
      setUploading(false);
    }
  }

  async function submitForReview() {
    setNotice(null);
    try {
      await submit.mutateAsync();
      setNotice({ tone: "success", title: tr("verification.submitted") });
    } catch (e) {
      setNotice({ tone: "destructive", title: tr("verification.couldntSubmit"), body: e instanceof Error ? e.message : undefined });
    }
  }

  return (
    <Screen scroll header={<ScreenHeader title={tr("verification.title")} />} style={{ gap: t.spacing.lg }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
        <Badge label={verificationStatusLabel(status)} tone={status === "verified" ? "success" : status === "pending" ? "warning" : status === "rejected" ? "danger" : "default"} />
        <Text variant="caption" color="muted" style={{ flex: 1 }}>
          {tr("verification.subtitle")}
        </Text>
      </View>

      {verified ? (
        <Notice tone="success" title={tr("verification.verifiedTitle")}>
          {tr("verification.verifiedBody")}
        </Notice>
      ) : pending ? (
        <Notice tone="warning" title={tr("verification.pendingTitle")}>
          {tr("verification.pendingBody")}
        </Notice>
      ) : (
        <Notice tone={status === "rejected" ? "destructive" : "default"} title={status === "rejected" ? tr("verification.rejectedTitle") : tr("verification.unverifiedTitle")}>
          {profile.verificationNote || (status === "rejected" ? tr("verification.rejectedBody") : tr("verification.unverifiedBody"))}
        </Notice>
      )}

      {notice ? (
        <Notice tone={notice.tone} title={notice.title}>
          {notice.body}
        </Notice>
      ) : null}

      <Card style={{ gap: t.spacing.md }}>
        <Text variant="heading">{tr("verification.documentsTitle")}</Text>
        {documents.length === 0 ? (
          <Text color="muted">{tr("verification.noDocuments")}</Text>
        ) : (
          documents.map((d) => (
            <View key={d.id} style={{ gap: 2, paddingVertical: t.spacing.xs, borderBottomWidth: 1, borderBottomColor: t.colors.border }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
                <Text variant="label" style={{ flex: 1 }}>
                  {tr(`verification.docType_${d.documentType}` as TranslationKey)}
                </Text>
                <Badge label={tr(`verification.docStatus_${d.status}` as TranslationKey)} tone={docStatusTone(d.status)} />
              </View>
              <Text variant="caption" color="muted">
                {shortDate(d.createdAt)}
              </Text>
              {!!d.reviewerNote && (
                <Text variant="caption" color="danger">
                  {d.reviewerNote}
                </Text>
              )}
            </View>
          ))
        )}
      </Card>

      {!verified && (
        <Card style={{ gap: t.spacing.md }}>
          <Text variant="heading">{tr("verification.uploadTitle")}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
            {docTypes.map((d) => (
              <Chip key={d} label={tr(`verification.docType_${d}` as TranslationKey)} selected={docType === d} onPress={() => setDocType(d)} />
            ))}
          </View>
          {numberNeeded && (
            <Input
              label={tr("verification.documentNumber")}
              value={docNumber}
              onChangeText={setDocNumber}
              autoCapitalize="characters"
              placeholder={docType === "udyam_certificate" ? tr("verification.udyamPlaceholder") : tr("verification.documentNumberPlaceholder")}
            />
          )}
          <Button title={file ? tr("verification.changeFile") : tr("verification.pickFile")} variant="secondary" onPress={() => void pick()} />
          {file ? (
            <Text variant="caption" color="muted" numberOfLines={1}>
              {file.name}
            </Text>
          ) : null}
          <Button title={uploading ? tr("verification.uploading") : tr("verification.upload")} loading={uploading} disabled={!file} onPress={() => void uploadDocument()} />
          <Text variant="caption" color="muted">
            {docType === "gst_certificate" ? tr("verification.gstinNote") : tr("verification.requirement")}
          </Text>
        </Card>
      )}

      {!verified && !pending && (
        <Button title={tr("verification.submit")} size="lg" loading={submit.isPending} onPress={() => void submitForReview()} />
      )}
      <View style={{ height: t.spacing.md }} />
    </Screen>
  );
}
