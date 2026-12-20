import React from "react";
import {
  Body,
  Button,
  Container,
  Head,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import type { TemplateEntry } from "./registry";

// prettier-ignore
const JARDIN_SIGNATURE_APK_URL = "https://github.com/af20091991/crjardin/releases/download/client-latest/JardinSignature.apk";

interface Props {
  civility?: string;
  firstName?: string;
  lastName?: string;
  premiumUrl?: string;
  unsubscribeUrl?: string;
}

const Email = ({ civility, firstName, lastName, premiumUrl, unsubscribeUrl }: Props) => {
  const recipient =
    [civility, firstName, lastName].filter((value) => value?.trim()).join(" ") ||
    "Madame, Monsieur";

  return (
    <Html lang="fr" dir="ltr">
      <Head />
      <Preview>Votre nouveau lien d'accès à votre espace jardin</Preview>
      <Body style={main}>
        <Container style={container}>
          <Text style={brand}>De la graine au jardin</Text>
          <Text style={paragraph}>Bonjour {recipient},</Text>
          <Text style={paragraph}>
            Votre espace jardin est désormais accessible à une nouvelle adresse, sur mon nom de
            domaine : <strong>pp.delagraineaujardin.com</strong>. Votre espace reste identique, avec
            vos comptes-rendus, photos, documents et calendrier des interventions.
          </Text>
          <Section style={buttonSection}>
            <Button href={premiumUrl} style={button}>
              Accéder à mon espace jardin
            </Button>
          </Section>
          <Text style={paragraph}>
            <strong>Pour faciliter vos prochaines visites :</strong>
          </Text>
          <Text style={paragraph}>
            • Si vous utilisez un téléphone <strong>Android</strong>, vous pouvez installer
            l'application <strong>Jardin Signature</strong> :{" "}
            <Link href={JARDIN_SIGNATURE_APK_URL} style={link}>
              télécharger l'application
            </Link>
            .
            <br />• Sinon, enregistrez simplement le lien ci-dessus dans vos favoris.
          </Text>
          <Text style={paragraph}>
            Si vous avez déjà enregistré l'ancien lien, il sera{" "}
            <strong>obsolète à partir du 22 décembre 2026</strong>. Pensez à le remplacer par le
            nouveau.
          </Text>
          <Text style={paragraph}>Merci pour votre confiance. Bien cordialement,</Text>
          <Text style={signature}>
            Anthony Fournier
            <br />
            <strong>De la graine au jardin</strong>
          </Text>
          <Text style={unsubscribe}>
            Vous recevez cet e-mail dans le cadre du suivi de votre jardin.{" "}
            {unsubscribeUrl ? (
              <Link href={unsubscribeUrl} style={unsubscribeLink}>
                Se désabonner
              </Link>
            ) : null}
          </Text>
        </Container>
      </Body>
    </Html>
  );
};

export const template = {
  component: Email,
  subject: () => "Votre nouveau lien d'accès à votre espace jardin — De la graine au jardin",
  displayName: "Nouveau lien d'accès Compte Premium",
  previewData: {
    civility: "Madame",
    firstName: "Sophie",
    lastName: "Martin",
    premiumUrl: "https://pp.delagraineaujardin.com/partage/exemple",
  },
} satisfies TemplateEntry;

const garamond = "Garamond, 'EB Garamond', 'Cormorant Garamond', Georgia, 'Times New Roman', serif";
const main = { backgroundColor: "#ffffff", fontFamily: garamond };
const container = { padding: "28px 24px", maxWidth: "640px", margin: "0 auto" };
const brand = {
  fontSize: "24px",
  fontWeight: 700,
  color: "#4F8E33",
  margin: "0",
  fontFamily: garamond,
};
const paragraph = {
  fontSize: "16px",
  lineHeight: "1.6",
  color: "#2f3a26",
  margin: "0 0 14px",
  fontFamily: garamond,
};
const buttonSection = { textAlign: "center" as const, margin: "26px 0" };
const button = {
  backgroundColor: "#4F8E33",
  borderRadius: "7px",
  color: "#ffffff",
  fontFamily: garamond,
  fontSize: "16px",
  fontWeight: 700,
  padding: "12px 22px",
  textDecoration: "none",
};
const link = { color: "#4F8E33", textDecoration: "underline" };
const signature = {
  fontSize: "16px",
  lineHeight: "1.55",
  color: "#2f3a26",
  fontFamily: garamond,
  marginTop: "18px",
};
const unsubscribe = {
  fontSize: "12px",
  lineHeight: "1.5",
  color: "#6b7564",
  fontFamily: garamond,
  marginTop: "24px",
};
const unsubscribeLink = { color: "#4F8E33", textDecoration: "underline" };
