// Tête d'un joueur : sa photo dans un cercle si le serveur en a une, sinon un visage dessiné (maillot aux couleurs
// de son club), ou un texte (label) pour les places vides.
// Les pastilles (numéro, points, indisponible…) se passent en enfants : elles débordent du cercle comme avant.
import { useState, type ReactNode } from 'react';
import { Image, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { getServerUrl } from '../lib/api';
import { GeneratedFace } from './GeneratedFace';

// Couleur stable par club (pas les vraies couleurs officielles : juste de quoi distinguer les clubs).
const CLUB_PALETTE = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0891b2', '#ca8a04', '#db2777', '#4f46e5', '#059669', '#b91c1c', '#7c3aed', '#0d9488', '#c2410c'];
export function clubColor(club: string) {
  let h = 0;
  for (const ch of club) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CLUB_PALETTE[h % CLUB_PALETTE.length];
}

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
  const uri = photoUri(photo);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const showPhoto = !!uri && failedUri !== uri;
  const inner = size - borderWidth * 2;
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
      {showPhoto ? (
        <Image
          source={{ uri }}
          onError={() => setFailedUri(uri)}
          accessibilityIgnoresInvertColors
          resizeMode="cover"
          style={{ position: 'absolute', top: 0, left: 0, width: inner, height: inner, borderRadius: inner / 2 }}
        />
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
