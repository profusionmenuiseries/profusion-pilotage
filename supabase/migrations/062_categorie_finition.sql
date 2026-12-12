-- Planning : catégorie « Finition » (comme l'agenda Krafteo du même nom)
alter type categorie_evt add value if not exists 'finition';
-- (rappels de fin : la finition est incluse, voir 061)
