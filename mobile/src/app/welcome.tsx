// Assistant de premier lancement (façon installation Windows) : bienvenue → serveur → tutoriel → c'est parti.
import { useEffect, useState } from 'react';
import { Image, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, ErrorText, InfoBox, Input, P } from '../components/ui';
import { StepView, TUTORIAL_STEPS } from '../features/tutorial';
import { getPendingInvite } from '../features/ux';
import { defaultServerUrl, normalizeServerUrl, testServer } from '../lib/api';
import { useSession } from '../lib/session';
import { colors, radius, spacing } from '../lib/theme';

type StepKind = 'welcome' | 'server' | number | 'done';
const STEPS: StepKind[] = ['welcome', 'server', ...TUTORIAL_STEPS.map((_, i) => i), 'done'];

export default function Welcome() {
  const { serverUrl, changeServer, completeOnboarding } = useSession();
  const [index, setIndex] = useState(0);
  const [url, setUrl] = useState(serverUrl || defaultServerUrl());
  const [serverOk, setServerOk] = useState<boolean | null>(null);
  const [testing, setTesting] = useState(false);
  // Arrivé par un lien d'invitation : on rappelle le code gardé de côté.
  const [invite, setInvite] = useState<string | null>(null);
  useEffect(() => {
    void getPendingInvite().then(setInvite);
  }, []);

  const step = STEPS[index];
  const isLast = index === STEPS.length - 1;

  async function checkServer() {
    setTesting(true);
    setServerOk(null);
    const ok = await testServer(url);
    if (ok) await changeServer(url);
    setServerOk(ok);
    setTesting(false);
  }

  const canNext = step !== 'server' || serverOk === true;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      {/* Barre de titre + progression */}
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <Text style={{ color: colors.muted, fontSize: 13, fontWeight: '600' }}>
          Assistant de configuration — étape {index + 1} sur {STEPS.length}
        </Text>
        <View style={{ height: 6, backgroundColor: colors.card, borderRadius: 3, marginTop: spacing.sm, overflow: 'hidden' }}>
          <View style={{ height: 6, width: `${((index + 1) / STEPS.length) * 100}%`, backgroundColor: colors.accent }} />
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 760, alignSelf: 'center', flex: 1 }}>
          {step === 'welcome' && (
            <View style={{ alignItems: 'center' }}>
              <Image source={require('../../assets/logo.png')} style={{ width: 300, height: 270, borderRadius: radius.lg }} resizeMode="contain" />
              <Text style={{ color: colors.text, fontSize: 28, fontWeight: '900', marginTop: spacing.lg, textAlign: 'center' }}>
                Bienvenue dans Mon Brémus !
              </Text>
              <P muted style={{ textAlign: 'center', marginTop: spacing.sm }}>
                Le fantasy rugby du Top 14 entre copains, esprit club et troisième mi-temps.
              </P>
              <Card style={{ marginTop: spacing.lg, width: '100%' }}>
                <P>Cet assistant va :</P>
                <P>① te connecter au serveur de ta bande</P>
                <P>② t’expliquer les règles en 2 minutes</P>
                <P style={{ marginBottom: 0 }}>③ te lancer dans le jeu</P>
              </Card>
            </View>
          )}

          {step === 'server' && (
            <View>
              <Text style={{ fontSize: 48, textAlign: 'center' }}>🔌</Text>
              <Text style={{ color: colors.text, fontSize: 24, fontWeight: '800', textAlign: 'center', marginBottom: spacing.lg }}>
                Connexion au serveur
              </Text>
              <P>
                Entre l’adresse du serveur Mon Brémus que ton organisateur t’a donnée (par exemple{' '}
                <Text style={{ color: colors.accent }}>https://bremus.mondomaine.fr</Text>).
              </P>
              <Input
                label="Adresse du serveur"
                value={url}
                onChangeText={(t) => {
                  setUrl(t);
                  setServerOk(null);
                }}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                placeholder="https://bremus.mondomaine.fr"
              />
              <Button title="Tester la connexion" onPress={checkServer} loading={testing} disabled={!url.trim()} variant="secondary" />
              {serverOk === true && <InfoBox tone="success">✅ Serveur trouvé : {normalizeServerUrl(url)}</InfoBox>}
              {serverOk === false && (
                <ErrorText>
                  ❌ Impossible de joindre ce serveur. Vérifie l’adresse (avec https://), ta connexion internet, et que le serveur est bien allumé.
                </ErrorText>
              )}
              {Platform.OS === 'web' ? <P muted>Sur le site web, l’adresse est normalement déjà remplie : teste-la simplement.</P> : null}
            </View>
          )}

          {typeof step === 'number' && <StepView step={TUTORIAL_STEPS[step]} />}

          {step === 'done' && (
            <View>
              <Text style={{ fontSize: 48, textAlign: 'center' }}>✅</Text>
              <Text style={{ color: colors.text, fontSize: 24, fontWeight: '800', textAlign: 'center', marginBottom: spacing.lg }}>
                Tout est prêt !
              </Text>
              <Card>
                <P>Ta check-list pour bien démarrer :</P>
                <P>☐ Crée ton compte (nom d’utilisateur + mot de passe, pas d’e-mail)</P>
                <P>☐ Crée une ligue… ou rejoins celle d’un pote avec son code à 6 caractères</P>
                <P>☐ Fais tes enchères secrètes au mercato</P>
                <P>☐ Le président lance la saison, puis aligne ton XV avant chaque journée</P>
                <P style={{ marginBottom: 0 }}>☐ Savoure la troisième mi-temps 🍻</P>
              </Card>
              {invite ? (
                <InfoBox tone="success">📨 Tu as été invité dans une ligue (code {invite}) : connecte-toi ou crée ton compte, on t’y emmène directement.</InfoBox>
              ) : null}
              <P muted>Tu pourras revoir ce tutoriel à tout moment dans Réglages → Tutoriel & règles.</P>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Boutons Précédent / Suivant */}
      <View style={{ flexDirection: 'row', gap: spacing.md, padding: spacing.lg, borderTopWidth: 1, borderColor: colors.border, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <Button title="◀ Précédent" variant="secondary" onPress={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0} style={{ flex: 1 }} />
        {isLast ? (
          <Button title="C'est parti ! 🏉" variant="success" onPress={completeOnboarding} style={{ flex: 1 }} />
        ) : (
          <Button title="Suivant ▶" onPress={() => setIndex((i) => i + 1)} disabled={!canNext} style={{ flex: 1 }} />
        )}
      </View>
    </SafeAreaView>
  );
}
