// Tête d'un joueur : sa photo dans un cercle si le serveur en a une, sinon un visage dessiné (maillot aux couleurs
// de son club), ou un texte (label) pour les places vides.
// Les pastilles (numéro, points, indisponible…) se passent en enfants : elles débordent du cercle comme avant.
import { useState, type ReactNode } from 'react';
import { Image, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { getServerUrl } from '../lib/api';
import { clubColors } from '../lib/clubs';
import { GeneratedFace } from './GeneratedFace';

export const clubColor = (club: string) => clubColors(club)[0];

/** Initiales « Prénom Nom » → « PN ». */
export function initialsOf(name: string) {
  const parts = name.split(' ').filter(Boolean);
  return `${parts[0]?.charAt(0) ?? ''}${parts.length > 1 ? (parts.at(-1)?.charAt(0) ?? '') : ''}`.toUpperCase();
}

/** Adresse complète d'une photo : le serveur renvoie un chemin (/photos/...), on y ajoute l'adresse du serveur. */
export function photoUri(photo?: string | null): string | null {
  if (!photo) return null;
  if (/^https?:\/\//i.test(photo)) return photo;
  return `${getServerUrl()}${photo}`;
}

/** « photo.jpg#gauche,haut,largeur,hauteur » : le carré du visage, en millièmes de la photo (absent : photo entière). */
function faceOf(uri: string | null): { uri: string; box: number[] | null } | null {
  if (!uri) return null;
  const [src, hash = ''] = uri.split('#');
  const box = hash.split(',').map(Number);
  return { uri: src, box: box.length === 4 && box.every((n) => n >= 0) && box[2] > 0 && box[3] > 0 ? box : null };
}

type Props = {
  size: number;
  photo?: string | null;
  /** Nom complet (pour les initiales). */
  name?: string;
  club?: string | null;
  /** Texte affiché sans photo (par défaut : les initiales). */
  label?: string;
  labelColor?: string;
  labelSize?: number;
  /** Couleur de fond sans photo (par défaut : couleur du club). */
  color?: string;
  borderColor?: string;
  borderWidth?: number;
  borderStyle?: 'solid' | 'dashed' | 'dotted';
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

export function PlayerAvatar({
  size,
  photo,
  name = '',
  club,
  label,
  labelColor = '#fff',
  labelSize,
  color,
  borderColor = '#ffffff',
  borderWidth = 2,
  borderStyle = 'solid',
  style,
  children,
}: Props) {
  const face = faceOf(photoUri(photo));
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const inner = size - borderWidth * 2;
  const [left, top, width, height] = face?.box ?? [0, 0, 1000, 1000];
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color ?? (club ? clubColor(club) : 'transparent'),
          borderWidth,
          borderStyle,
          borderColor,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      {face && failedUri !== face.uri ? (
        <View style={{ position: 'absolute', top: 0, left: 0, width: inner, height: inner, borderRadius: inner / 2, overflow: 'hidden' }}>
          <Image
            source={{ uri: face.uri }}
            onError={() => setFailedUri(face.uri)}
            accessibilityIgnoresInvertColors
            resizeMode="cover"
            style={{ position: 'absolute', left: (-left / width) * inner, top: (-top / height) * inner, width: (1000 / width) * inner, height: (1000 / height) * inner }}
          />
        </View>
      ) : label === undefined && name ? (
        <View style={{ position: 'absolute', top: 0, left: 0 }}>
          <GeneratedFace d={inner} seed={`${name}|${club ?? ''}`} jersey={color ?? (club ? clubColor(club) : '#38bdf8')} />
        </View>
      ) : (
        <Text style={{ color: labelColor, fontWeight: '900', fontSize: labelSize ?? size * 0.34 }}>{label ?? initialsOf(name)}</Text>
      )}
      {children}
    </View>
  );
}
