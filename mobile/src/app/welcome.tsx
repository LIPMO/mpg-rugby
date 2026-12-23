// Assistant de premier lancement (façon installation Windows) : bienvenue → serveur → tutoriel → c'est parti.
import { useEffect, useState } from 'react';
import { Image, ScrollView, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Backdrop, Button, Card, ErrorText, FadeIn, InfoBox, P } from '../components/ui';
import { StepView, TUTORIAL_STEPS } from '../features/tutorial';
import { getPendingInvite } from '../features/ux';
import { defaultServerUrl, testServer } from '../lib/api';
import { useSession } from '../lib/session';
import { alpha, colors, glass, radius, spacing } from '../lib/theme';

const INTRO = TUTORIAL_STEPS.filter((s) => s.intro);
type StepKind = 'welcome' | 'server' | number | 'done';
const STEPS: StepKind[] = ['welcome', 'server', ...INTRO.map((_, i) => i), 'done'];

export default function Welcome() {
  const { changeServer, completeOnboarding } = useSession();
  const [index, setIndex] = useState(0);
  const [url] = useState(defaultServerUrl());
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
      <Backdrop />
      {/* Barre de titre + progression */}
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <Text style={{ color: colors.amberSoft, fontSize: 12, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' }}>
          Mise en place · {index + 1} / {STEPS.length}
        </Text>
        <View style={{ flexDirection: 'row', gap: 4, marginTop: spacing.sm }}>
          {STEPS.map((_, i) => (
            <View
              key={i}
              style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i <= index ? colors.accent : 'rgba(255,255,255,0.1)' }}
            />
          ))}
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 760, alignSelf: 'center', flex: 1 }}>
          {step === 'welcome' && (
            <FadeIn style={{ alignItems: 'center' }}>
              <View style={{ marginTop: spacing.lg, borderRadius: 44, padding: 6, backgroundColor: alpha(colors.amber, 0.14), borderWidth: 1, borderColor: alpha(colors.amber, 0.35) }}>
                <Image source={require('../../assets/icon.png')} style={{ width: 168, height: 168, borderRadius: 38 }} resizeMode="cover" />
              </View>
              <Text style={{ color: colors.text, fontSize: 32, fontWeight: '900', marginTop: spacing.xl, textAlign: 'center', letterSpacing: -0.5 }}>
                Bienvenue dans Mon Brémus !
              </Text>
              <P muted style={{ textAlign: 'center', marginTop: spacing.sm }}>
                Le rugby du Top 14 entre copains, esprit club et troisième mi-temps.
              </P>
              <Card style={{ marginTop: spacing.lg, width: '100%' }}>
                <P>Cet assistant va :</P>
                <P>① te connecter au serveur du jeu</P>
                <P>② t’expliquer les règles en 2 minutes</P>
                <P style={{ marginBottom: 0 }}>③ te lancer dans le jeu</P>
              </Card>
            </FadeIn>
          )}

          {step === 'server' && (
            <FadeIn>
              <Text style={{ fontSize: 52, textAlign: 'center', marginTop: spacing.lg }}>🍻</Text>
              <Text style={{ color: colors.text, fontSize: 28, fontWeight: '900', textAlign: 'center', marginBottom: spacing.sm, letterSpacing: -0.4 }}>
                Rejoindre le serveur
              </Text>
              <P muted style={{ textAlign: 'center', marginBottom: spacing.lg }}>Un seul comptoir pour tout le monde : on t’y attend.</P>
              <View style={[glass(true), { borderRadius: radius.lg, padding: spacing.lg, marginBottom: spacing.md, alignItems: 'center', overflow: 'hidden' }, serverOk ? { borderColor: colors.success } : null]}>
                <LinearGradient
                  colors={[alpha(colors.amber, 0.18), 'transparent']}
                  style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
                  pointerEvents="none"
                />
                <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' }}>Serveur officiel</Text>
                <Text style={{ color: colors.amberSoft, fontSize: 26, fontWeight: '900', marginTop: 6 }}>{url.replace(/^https?:\/\//, '')}</Text>
                <Text style={{ color: serverOk ? colors.success : colors.faint, fontSize: 13, marginTop: 6 }}>
                  {serverOk ? '● En ligne' : '○ Pas encore connecté'}
                </Text>
              </View>
              {serverOk === true ? (
                <InfoBox tone="success">✅ C’est bon, tu as rejoint le serveur. Appuie sur « Suivant ».</InfoBox>
              ) : (
                <Button title="Rejoindre ce serveur" onPress={checkServer} loading={testing} />
              )}
              {serverOk === false && (
                <ErrorText>❌ Impossible de joindre le serveur. Vérifie ta connexion internet et réessaie dans un instant.</ErrorText>
              )}
            </FadeIn>
          )}

          {typeof step === 'number' && <StepView step={INTRO[step]} />}

          {step === 'done' && (
            <FadeIn>
              <Text style={{ fontSize: 52, textAlign: 'center', marginTop: spacing.lg }}>🌭</Text>
              <Text style={{ color: colors.text, fontSize: 28, fontWeight: '900', textAlign: 'center', marginBottom: spacing.lg, letterSpacing: -0.4 }}>
                Tout est prêt !
              </Text>
              <Card>
                <P>Ta check-list pour bien démarrer :</P>
                <P>☐ Crée ton compte (nom d’utilisateur + mot de passe, pas d’e-mail)</P>
                <P>☐ Lance une partie express, crée ta ligue, ou rejoins celle d’un pote avec son code</P>
                <P>☐ Aligne ton XV avant le premier coup d’envoi du week-end</P>
                <P>☐ Pose tes pronos et défie un adversaire en duel express</P>
                <P style={{ marginBottom: 0 }}>☐ Savoure la troisième mi-temps au Bar 🍻</P>
              </Card>
              {invite ? (
                <InfoBox tone="success">📨 Tu as été invité dans une ligue (code {invite}) : connecte-toi ou crée ton compte, on t’y emmène directement.</InfoBox>
              ) : null}
              <P muted>Toutes les règles sont à lire quand tu veux : bouton 📖 Règles sur l’accueil.</P>
            </FadeIn>
          )}
        </View>
      </ScrollView>

      {/* Boutons Précédent / Suivant */}
      <View style={{ flexDirection: 'row', gap: spacing.md, padding: spacing.lg, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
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
