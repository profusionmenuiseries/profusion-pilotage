/** Nuancier RAL Classic complet (teintes indicatives pour l'affichage), regroupé par famille */
const L = (t) => t.trim().split('\n').map((l) => { const [c, h, ...n] = l.trim().split(' '); return [c, n.join(' '), h]; });

export const GROUPES_RAL = [
  ['Jaunes et beiges', L(`
    1000 #CDBA88 Beige vert
    1001 #D0B084 Beige
    1002 #D2AA6D Jaune sable
    1003 #F9A900 Jaune de sécurité
    1004 #E49E00 Jaune or
    1005 #CB8F00 Jaune miel
    1006 #E19000 Jaune maïs
    1007 #E88C00 Jaune narcisse
    1011 #AF8050 Beige brun
    1012 #DDAF27 Jaune citron
    1013 #E3D9C6 Blanc perlé
    1014 #DDC49A Ivoire
    1015 #E6D2B5 Ivoire clair
    1016 #F1DD38 Jaune soufre
    1017 #F6A950 Jaune safran
    1018 #FACA30 Jaune zinc
    1019 #A48F7A Beige gris
    1020 #A08F65 Jaune olive
    1021 #F6B600 Jaune colza
    1023 #F7B500 Jaune signalisation
    1024 #BA8F4C Jaune ocre
    1026 #FFFF00 Jaune brillant
    1027 #A77F0E Jaune curry
    1028 #FF9B00 Jaune melon
    1032 #E2A300 Jaune genêt
    1033 #F99A1C Jaune dahlia
    1034 #EB9C52 Jaune pastel
    1035 #908370 Beige nacré
    1036 #80643F Or nacré
    1037 #F09200 Jaune soleil`)],
  ['Oranges', L(`
    2000 #DA6E00 Orange jaune
    2001 #BA481B Orange rouge
    2002 #BF3922 Orange sang
    2003 #F67828 Orange pastel
    2004 #E25303 Orange pur
    2005 #FF4D06 Orange brillant
    2007 #FFB200 Orange clair brillant
    2008 #ED6B21 Orange rouge clair
    2009 #DE5307 Orange signalisation
    2010 #D05D28 Orange de sécurité
    2011 #E26E0E Orange foncé
    2012 #D5654D Orange saumon
    2013 #923E25 Orange nacré
    2017 #FC5500 Orange RAL`)],
  ['Rouges', L(`
    3000 #A72920 Rouge feu
    3001 #9B2423 Rouge de sécurité
    3002 #9B2321 Rouge carmin
    3003 #861A22 Rouge rubis
    3004 #6B1C23 Rouge pourpre
    3005 #59191F Rouge vin
    3007 #3E2022 Rouge noir
    3009 #6D342D Rouge oxyde
    3011 #782423 Rouge brun
    3012 #C5856D Rouge beige
    3013 #972E25 Rouge tomate
    3014 #CB7375 Vieux rose
    3015 #D8A0A6 Rose clair
    3016 #A63D30 Rouge corail
    3017 #CA555D Rosé
    3018 #C63F4A Rouge fraise
    3020 #BB1F11 Rouge signalisation
    3022 #CF6955 Rouge saumon
    3024 #FF2D21 Rouge brillant
    3026 #FF2A1C Rouge clair brillant
    3027 #AB273C Rouge framboise
    3028 #CC2C24 Rouge pur
    3031 #A63437 Rouge oriental
    3032 #701D24 Rouge rubis nacré
    3033 #A53A2E Rose nacré`)],
  ['Violets', L(`
    4001 #816183 Lilas rouge
    4002 #8D3C4B Violet rouge
    4003 #C4618C Violet bruyère
    4004 #651E38 Violet bordeaux
    4005 #76689A Lilas bleu
    4006 #903373 Pourpre signalisation
    4007 #47243C Violet pourpre
    4008 #844C82 Violet de sécurité
    4009 #9D8692 Violet pastel
    4010 #BB4077 Télémagenta
    4011 #6E6387 Violet nacré
    4012 #6A6B7F Mûre nacré`)],
  ['Bleus', L(`
    5000 #304F6E Bleu violet
    5001 #0E4C64 Bleu vert
    5002 #00387A Bleu outremer
    5003 #1F3855 Bleu saphir
    5004 #191E28 Bleu noir
    5005 #005387 Bleu de sécurité
    5007 #376B8C Bleu brillant
    5008 #2B3A44 Bleu gris
    5009 #225F78 Bleu azur
    5010 #004F7C Bleu gentiane
    5011 #1A2B3C Bleu acier
    5012 #0089B6 Bleu clair
    5013 #193153 Bleu cobalt
    5014 #637D96 Bleu pigeon
    5015 #007CB0 Bleu ciel
    5017 #005B8C Bleu signalisation
    5018 #058B8C Bleu turquoise
    5019 #005E83 Bleu capri
    5020 #00414B Bleu océan
    5021 #007577 Bleu d’eau
    5022 #222D5A Bleu nocturne
    5023 #42698C Bleu distant
    5024 #6093AC Bleu pastel
    5025 #21697C Bleu gentiane nacré
    5026 #0F3052 Bleu nuit nacré`)],
  ['Verts', L(`
    6000 #3C7460 Vert patine
    6001 #366735 Vert émeraude
    6002 #325928 Vert feuillage
    6003 #50533C Vert olive
    6004 #024442 Vert bleu
    6005 #114232 Vert mousse
    6006 #3C392E Olive gris
    6007 #2C3222 Vert bouteille
    6008 #36342A Vert brun
    6009 #27352A Vert sapin
    6010 #4D6F39 Vert herbe
    6011 #6C7C59 Vert réséda
    6012 #303D3A Vert noir
    6013 #7D765A Vert jonc
    6014 #474135 Olive jaune
    6015 #3D3D36 Olive noir
    6016 #00694C Vert turquoise
    6017 #587F40 Vert mai
    6018 #61993B Vert jaune
    6019 #B9CEAC Vert blanc
    6020 #37422F Vert oxyde chromique
    6021 #8A9977 Vert pâle
    6022 #3A3327 Olive brun
    6024 #008351 Vert signalisation
    6025 #5E6E3B Vert fougère
    6026 #005F4E Vert opale
    6027 #7EBAB5 Vert clair
    6028 #315442 Vert pin
    6029 #006F3D Vert menthe
    6032 #237F52 Vert de sécurité
    6033 #46877F Turquoise menthe
    6034 #7AACAC Turquoise pastel
    6035 #194D25 Vert nacré
    6036 #04574B Vert opale nacré
    6037 #008B29 Vert pur
    6038 #00B51A Vert brillant
    6039 #B3C43E Vert fibreux`)],
  ['Gris', L(`
    7000 #7A888E Gris petit-gris
    7001 #8C969D Gris argent
    7002 #817863 Gris olive
    7003 #7A7669 Gris mousse
    7004 #9B9B9B Gris de sécurité
    7005 #6C6E6B Gris souris
    7006 #766A5E Gris beige
    7008 #745E3D Gris kaki
    7009 #5D6058 Gris vert
    7010 #585C56 Gris tente
    7011 #52595D Gris fer
    7012 #575D5E Gris basalte
    7013 #575044 Gris brun
    7015 #4F5358 Gris ardoise
    7016 #383E42 Gris anthracite
    7021 #2F3234 Gris noir
    7022 #4C4A44 Gris terre d’ombre
    7023 #808076 Gris béton
    7024 #45494E Gris graphite
    7026 #374345 Gris granit
    7030 #928E85 Gris pierre
    7031 #5B686D Gris bleu
    7032 #B5B0A1 Gris silex
    7033 #7F8274 Gris ciment
    7034 #92886F Gris jaune
    7035 #C5C7C4 Gris clair
    7036 #979392 Gris platine
    7037 #7A7B7A Gris poussière
    7038 #B0B0A9 Gris agate
    7039 #6B665E Gris quartz
    7040 #989EA1 Gris fenêtre
    7042 #8E9291 Gris signalisation A
    7043 #4F5250 Gris signalisation B
    7044 #B7B3A8 Gris soie
    7045 #8D9295 Télégris 1
    7046 #7E868A Télégris 2
    7047 #C8C8C7 Télégris 4
    7048 #817B73 Gris souris nacré`)],
  ['Bruns', L(`
    8000 #89693F Brun vert
    8001 #9D622B Brun terre de Sienne
    8002 #794D3E Brun de sécurité
    8003 #7E4B27 Brun argile
    8004 #8D4931 Brun cuivré
    8007 #70462B Brun fauve
    8008 #724A25 Brun olive
    8011 #5A3826 Brun noisette
    8012 #66332B Brun rouge
    8014 #4A3526 Brun sépia
    8015 #5E2F26 Marron
    8016 #4C2B20 Brun acajou
    8017 #442F29 Brun chocolat
    8019 #3D3635 Brun gris
    8022 #1A1718 Brun noir
    8023 #A45729 Brun orangé
    8024 #795038 Brun beige
    8025 #755847 Brun pâle
    8028 #513A2A Brun terre
    8029 #7F4031 Cuivre nacré`)],
  ['Blancs et noirs', L(`
    9001 #E9E0D2 Blanc crème
    9002 #D7D5CB Blanc gris
    9003 #ECECE7 Blanc de sécurité
    9004 #2B2B2C Noir de sécurité
    9005 #0E0E10 Noir foncé
    9006 #A1A1A0 Aluminium blanc
    9007 #878581 Aluminium gris
    9010 #F1ECE1 Blanc pur
    9011 #27292B Noir graphite
    9012 #F8F2E1 Blanc salle blanche
    9016 #F1F0EA Blanc signalisation
    9017 #2A292A Noir signalisation
    9018 #C8CBC4 Blanc papyrus
    9022 #858583 Gris clair nacré
    9023 #797B7A Gris foncé nacré`)],
];

/** Teintes courantes des fabricants (sablés, plaxés) proposées en tête de liste */
export const TEINTES_COURANTES = [
  ['9016', 'Blanc signalisation', '#F1F0EA'], ['7016', 'Gris anthracite', '#383E42'], ['9005', 'Noir foncé', '#0E0E10'],
  ['2100', 'Noir sablé', '#2B2B2C'], ['2900', 'Noir sablé', '#26272A'], ['2800', 'Gris sablé', '#4A4B4E'], ['2700', 'Gris sablé', '#3A3C40'],
  ['1247', 'Beige sablé', '#C7B596'], ['7039', 'Gris quartz', '#6B665E'], ['7022', 'Gris terre d’ombre', '#4C4A44'], ['9010', 'Blanc pur', '#F1ECE1'], ['1015', 'Ivoire clair', '#E6D2B5'],
];
export const PLAXES = [['Chêne doré', '#9A6A33'], ['Chêne irlandais', '#7A5232'], ['Chêne naturel', '#B88A55'], ['Noyer', '#5B3A24'], ['Acajou', '#6E2E1F'], ['Gris anthracite plaxé', '#3A4044'], ['Gris quartz plaxé', '#6B665E'], ['Gris basalte plaxé', '#575D5E'], ['Noir plaxé', '#151517'], ['Anodisé naturel', '#BFC1C2'], ['Inox brossé', '#B8BBBD']];

export const RAL = GROUPES_RAL.flatMap(([, l]) => l);
export const RAL_PAR_CODE = Object.fromEntries([...RAL, ...TEINTES_COURANTES].map(([c, n, h]) => [c, { nom: n, hex: h }]));
/** Libellé enregistré pour un RAL : « RAL 7016 Gris anthracite » */
export const libelleRal = (code) => (RAL_PAR_CODE[code] ? `RAL ${code} ${RAL_PAR_CODE[code].nom}` : `RAL ${code}`);

/** Retrouve une teinte à partir d'un texte saisi (« 7016 », « RAL 7016 », « anthracite », « chêne doré ») */
export function teinte(texte) {
  const t = String(texte || '').toLowerCase().trim();
  if (!t) return null;
  const code = t.match(/\b(\d{4})\b/)?.[1];
  if (code && RAL_PAR_CODE[code]) return RAL_PAR_CODE[code].hex;
  const p = PLAXES.find(([n]) => t.includes(n.toLowerCase()));
  if (p) return p[1];
  const nom = t.replace(/^ral\s*/, '').trim();
  const r = [...TEINTES_COURANTES, ...RAL].find(([, n]) => n.toLowerCase() === nom) || [...TEINTES_COURANTES, ...RAL].find(([, n]) => n.toLowerCase().includes(nom));
  return r?.[2] || null;
}
