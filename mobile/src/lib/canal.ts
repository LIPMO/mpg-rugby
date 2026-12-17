// Canal de distribution, fixé à la compilation : « play » pour l'AAB du Play Store, sinon APK (ADB, GitHub).
// Google interdit à une appli du Play Store de se mettre à jour autrement que par le Play Store :
// dans ce cas, aucun lien de téléchargement d'APK n'est montré.
export const PLAY_STORE = process.env.EXPO_PUBLIC_CANAL === 'play';
