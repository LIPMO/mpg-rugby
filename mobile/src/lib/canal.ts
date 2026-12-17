// Canal de distribution, fixé dans la partie native de l'appli (en-tête expo-channel-name des mises à jour) :
// « play » pour l'AAB du Play Store, sinon APK (ADB, GitHub). Lu à l'exécution, il reste juste
// même après une mise à jour à distance de l'interface.
// Google interdit à une appli du Play Store de se mettre à jour autrement que par le Play Store :
// dans ce cas, aucun lien de téléchargement d'APK n'est montré.
import * as Updates from 'expo-updates';

export const PLAY_STORE = Updates.channel === 'play' || process.env.EXPO_PUBLIC_CANAL === 'play';
