# Every line, stop by stop

A reading copy of the network file for the Lines canvas: 297 stations on 31 lines, from `packages/data/generated/network.json` (feed version `sha256:9c7de36ee092`, built 2026-12-08), written by `spike/list-stops.py`. Names are the feed's own; the app drops a trailing "BART" or "Station" when it shows them. Rank 0 is a system's busiest third and its places to change, rank 2 its quietest (`docs/map.md` › Stations by rank). "Change for" is the app's rule: another system's station within 450 m, and for Caltrain the stations the network file names. Nothing here is typed by hand.

## Caltrain: 1 line, 30 stations

### Caltrain · `caltrain` · #15171c · 30 stops · 123.5 km

1. San Francisco · `san-francisco` · rank 0 · change for Muni Metro
2. 22nd Street · `22nd-street` · rank 0 · change for Muni Metro
3. Bayshore · `bayshore` · rank 0 · change for Muni Metro
4. South San Francisco · `south-san-francisco` · rank 1
5. San Bruno · `san-bruno` · rank 2
6. Millbrae · `millbrae` · rank 0 · change for BART
7. Broadway · `broadway` · rank 2
8. Burlingame · `burlingame` · rank 2
9. San Mateo · `san-mateo` · rank 1
10. Hayward Park · `hayward-park` · rank 2
11. Hillsdale · `hillsdale` · rank 1
12. Belmont · `belmont` · rank 2
13. San Carlos · `san-carlos` · rank 2
14. Redwood City · `redwood-city` · rank 1
15. Menlo Park · `menlo-park` · rank 2
16. Palo Alto · `palo-alto` · rank 1
17. California Avenue · `california-avenue` · rank 2
18. San Antonio · `san-antonio` · rank 2
19. Mountain View · `mountain-view` · rank 0 · change for VTA light rail
20. Sunnyvale · `sunnyvale` · rank 1
21. Lawrence · `lawrence` · rank 2
22. Santa Clara · `santa-clara` · rank 0 · change for Regional rail
23. College Park · `college-park` · rank 2
24. San Jose Diridon · `san-jose-diridon` · rank 0 · change for VTA light rail, Regional rail
25. Tamien · `tamien` · rank 0 · change for VTA light rail
26. Capitol · `capitol` · rank 2
27. Blossom Hill · `blossom-hill` · rank 2
28. Morgan Hill · `morgan-hill` · rank 2
29. San Martin · `san-martin` · rank 2
30. Gilroy · `gilroy` · rank 0

## BART: 6 lines, 50 stations

### Blue · `bart:blue` · #0099cc · 18 stops · 62.6 km

1. Daly City BART · `bart:daly-city-bart` · rank 0
2. Balboa Park · `bart:901809` · rank 0 · change for Muni Metro
3. Glen Park · `bart:901709` · rank 0 · change for Muni Metro
4. 24th Street / Mission · `bart:901609` · rank 1
5. 16th Street / Mission · `bart:901509` · rank 1
6. Civic Center BART · `bart:civic-center-bart` · rank 0 · change for Muni Metro
7. Powell · `bart:powell` · rank 0 · change for Muni Metro
8. Montgomery BART · `bart:montgomery-bart` · rank 0 · change for Muni Metro
9. Embarcadero BART · `bart:embarcadero-bart` · rank 0 · change for Muni Metro, Ferries
10. West Oakland · `bart:901109` · rank 0
11. Lake Merritt · `bart:902109` · rank 0
12. Fruitvale · `bart:fruitvale` · rank 1
13. Oakland Coliseum BART · `bart:oakland-coliseum-bart` · rank 0 · change for Regional rail
14. San Leandro · `bart:902409` · rank 1
15. Bay Fair · `bart:902509` · rank 0
16. Castro Valley · `bart:905109` · rank 2
17. West Dublin / Pleasanton · `bart:905209` · rank 2
18. Dublin / Pleasanton BART · `bart:dublin-pleasanton-bart` · rank 0

### Green · `bart:green` · #339933 · 22 stops · 85.7 km

1. Daly City BART · `bart:daly-city-bart` · rank 0
2. Balboa Park · `bart:901809` · rank 0 · change for Muni Metro
3. Glen Park · `bart:901709` · rank 0 · change for Muni Metro
4. 24th Street / Mission · `bart:901609` · rank 1
5. 16th Street / Mission · `bart:901509` · rank 1
6. Civic Center BART · `bart:civic-center-bart` · rank 0 · change for Muni Metro
7. Powell · `bart:powell` · rank 0 · change for Muni Metro
8. Montgomery BART · `bart:montgomery-bart` · rank 0 · change for Muni Metro
9. Embarcadero BART · `bart:embarcadero-bart` · rank 0 · change for Muni Metro, Ferries
10. West Oakland · `bart:901109` · rank 0
11. Lake Merritt · `bart:902109` · rank 0
12. Fruitvale · `bart:fruitvale` · rank 1
13. Oakland Coliseum BART · `bart:oakland-coliseum-bart` · rank 0 · change for Regional rail
14. San Leandro · `bart:902409` · rank 1
15. Bay Fair · `bart:902509` · rank 0
16. Hayward · `bart:902609` · rank 1
17. South Hayward · `bart:902709` · rank 1
18. Union City BART · `bart:union-city-bart` · rank 1
19. Fremont · `bart:902909` · rank 1
20. Warm Springs South Fremont BART · `bart:warm-springs-south-fremont-bart` · rank 1
21. Great Mall/Milpitas BART · `bart:great-mall-milpitas-bart` · rank 0 · change for VTA light rail
22. Berryessa / North San Jose · `bart:909509` · rank 0

### Grey · `bart:grey` · #b0bec7 · 2 stops · 5.1 km

1. Oak · `bart:oak` · rank 0
2. Oakland Coliseum BART · `bart:oakland-coliseum-bart` · rank 0 · change for Regional rail

### Orange · `bart:orange` · #ff9933 · 21 stops · 81.4 km

1. Berryessa / North San Jose · `bart:909509` · rank 0
2. Great Mall/Milpitas BART · `bart:great-mall-milpitas-bart` · rank 0 · change for VTA light rail
3. Warm Springs South Fremont BART · `bart:warm-springs-south-fremont-bart` · rank 1
4. Fremont · `bart:902909` · rank 1
5. Union City BART · `bart:union-city-bart` · rank 1
6. South Hayward · `bart:902709` · rank 1
7. Hayward · `bart:902609` · rank 1
8. Bay Fair · `bart:902509` · rank 0
9. San Leandro · `bart:902409` · rank 1
10. Oakland Coliseum BART · `bart:oakland-coliseum-bart` · rank 0 · change for Regional rail
11. Fruitvale · `bart:fruitvale` · rank 1
12. Lake Merritt · `bart:902109` · rank 0
13. 12th St Oakland City Center BART · `bart:12th-st-oakland-city-center-bart` · rank 0
14. 19TH St Oakland BART · `bart:19th-st-oakland-bart` · rank 1
15. MacArthur BART · `bart:macarthur-bart` · rank 0
16. Ashby · `bart:904109` · rank 1
17. Downtown Berkeley · `bart:904209` · rank 1
18. North Berkeley · `bart:904309` · rank 1
19. El Cerrito Plaza · `bart:904409` · rank 1
20. El Cerrito Del Norte BART · `bart:el-cerrito-del-norte-bart` · rank 1
21. Richmond BART/Amtrak · `bart:richmond-bart-amtrak` · rank 0 · change for Regional rail

### Red · `bart:red` · #ff0000 · 24 stops · 60.0 km

1. Millbrae BART · `bart:millbrae-bart` · rank 0 · change for Caltrain
2. Sfo · `bart:sfo` · rank 1
3. San Bruno · `bart:906309` · rank 1
4. South San Francisco · `bart:906209` · rank 1
5. Colma · `bart:906109` · rank 1
6. Daly City BART · `bart:daly-city-bart` · rank 0
7. Balboa Park · `bart:901809` · rank 0 · change for Muni Metro
8. Glen Park · `bart:901709` · rank 0 · change for Muni Metro
9. 24th Street / Mission · `bart:901609` · rank 1
10. 16th Street / Mission · `bart:901509` · rank 1
11. Civic Center BART · `bart:civic-center-bart` · rank 0 · change for Muni Metro
12. Powell · `bart:powell` · rank 0 · change for Muni Metro
13. Montgomery BART · `bart:montgomery-bart` · rank 0 · change for Muni Metro
14. Embarcadero BART · `bart:embarcadero-bart` · rank 0 · change for Muni Metro, Ferries
15. West Oakland · `bart:901109` · rank 0
16. 12th St Oakland City Center BART · `bart:12th-st-oakland-city-center-bart` · rank 0
17. 19TH St Oakland BART · `bart:19th-st-oakland-bart` · rank 1
18. MacArthur BART · `bart:macarthur-bart` · rank 0
19. Ashby · `bart:904109` · rank 1
20. Downtown Berkeley · `bart:904209` · rank 1
21. North Berkeley · `bart:904309` · rank 1
22. El Cerrito Plaza · `bart:904409` · rank 1
23. El Cerrito Del Norte BART · `bart:el-cerrito-del-norte-bart` · rank 1
24. Richmond BART/Amtrak · `bart:richmond-bart-amtrak` · rank 0 · change for Regional rail

### Yellow · `bart:yellow` · #ffff33 · 28 stops · 100.0 km

1. Millbrae BART · `bart:millbrae-bart` · rank 0 · change for Caltrain
2. Sfo · `bart:sfo` · rank 1
3. San Bruno · `bart:906309` · rank 1
4. South San Francisco · `bart:906209` · rank 1
5. Colma · `bart:906109` · rank 1
6. Daly City BART · `bart:daly-city-bart` · rank 0
7. Balboa Park · `bart:901809` · rank 0 · change for Muni Metro
8. Glen Park · `bart:901709` · rank 0 · change for Muni Metro
9. 24th Street / Mission · `bart:901609` · rank 1
10. 16th Street / Mission · `bart:901509` · rank 1
11. Civic Center BART · `bart:civic-center-bart` · rank 0 · change for Muni Metro
12. Powell · `bart:powell` · rank 0 · change for Muni Metro
13. Montgomery BART · `bart:montgomery-bart` · rank 0 · change for Muni Metro
14. Embarcadero BART · `bart:embarcadero-bart` · rank 0 · change for Muni Metro, Ferries
15. West Oakland · `bart:901109` · rank 0
16. 12th St Oakland City Center BART · `bart:12th-st-oakland-city-center-bart` · rank 0
17. 19TH St Oakland BART · `bart:19th-st-oakland-bart` · rank 1
18. MacArthur BART · `bart:macarthur-bart` · rank 0
19. Rockridge · `bart:903109` · rank 2
20. Orinda · `bart:903209` · rank 2
21. Lafayette · `bart:903309` · rank 2
22. Walnut Creek BART · `bart:walnut-creek-bart` · rank 2
23. Pleasant Hill BART · `bart:pleasant-hill-bart` · rank 2
24. Concord · `bart:903609` · rank 2
25. North Concord / Martinez · `bart:903709` · rank 2
26. Pittsburg / Bay Point · `bart:903809` · rank 2
27. Pittsburg Center · `bart:908209` · rank 2
28. Antioch · `bart:908309` · rank 0

## VTA light rail: 4 lines, 59 stations

### Blue Line · `vta:blue-line` · #007acc · 26 stops · 26.9 km

1. Santa Teresa Station · `vta:ps-trsa` · rank 0
2. Cottle Station · `vta:ps-cttl` · rank 2
3. Snell Station · `vta:ps-snll` · rank 2
4. Blossom Hill Station · `vta:ps-blsm` · rank 2
5. Ohlone-Chynoweth Station · `vta:ps-ohlo` · rank 2
6. Branham Station · `vta:ps-brnm` · rank 2
7. Capitol Station · `vta:ps-cptl` · rank 2
8. Curtner Station · `vta:ps-curt` · rank 2
9. Tamien Station · `vta:ps-tamn` · rank 0 · change for Caltrain
10. Virginia Station · `vta:ps-virg` · rank 2
11. Children's Discovery Museum Station · `vta:ps-cdms` · rank 2
12. Convention Center Station · `vta:ps-conv` · rank 0
13. San Antonio Station · `vta:64747` · rank 1
14. Santa Clara Station · `vta:64748` · rank 1
15. Saint James Station · `vta:64749` · rank 1
16. Japantown/Ayer Station · `vta:ps-japn` · rank 1
17. Civic Center Station · `vta:ps-civc` · rank 0
18. Gish Station · `vta:ps-gish` · rank 1
19. Metro/Airport Station · `vta:ps-metr` · rank 1
20. Karina Station · `vta:ps-krna` · rank 1
21. Component Station · `vta:ps-comp` · rank 1
22. Bonaventura Station · `vta:ps-bona` · rank 1
23. Orchard Station · `vta:ps-orch` · rank 1
24. River Oaks Station · `vta:ps-roak` · rank 1
25. Tasman Station · `vta:ps-tasm` · rank 0
26. Baypointe Station · `vta:ps-bayp` · rank 0

### Green Line · `vta:green-line` · #379400 · 26 stops · 22.8 km

1. Winchester Station · `vta:ps-winc` · rank 0
2. Campbell Station · `vta:ps-cmbl` · rank 2
3. Hamilton Station · `vta:ps-haml` · rank 2
4. Bascom Station · `vta:ps-basc` · rank 2
5. Fruitdale Station · `vta:ps-frtd` · rank 2
6. Race Station · `vta:ps-race` · rank 2
7. San Jose Diridon Station · `vta:san-jose-diridon-station` · rank 0 · change for Caltrain, Regional rail
8. San Fernando Station · `vta:ps-sfnd` · rank 0 · change for Regional rail
9. Convention Center Station · `vta:ps-conv` · rank 0
10. San Antonio Station · `vta:64747` · rank 1
11. Santa Clara Station · `vta:64748` · rank 1
12. Saint James Station · `vta:64749` · rank 1
13. Japantown/Ayer Station · `vta:ps-japn` · rank 1
14. Civic Center Station · `vta:ps-civc` · rank 0
15. Gish Station · `vta:ps-gish` · rank 1
16. Metro/Airport Station · `vta:ps-metr` · rank 1
17. Karina Station · `vta:ps-krna` · rank 1
18. Component Station · `vta:ps-comp` · rank 1
19. Bonaventura Station · `vta:ps-bona` · rank 1
20. Orchard Station · `vta:ps-orch` · rank 1
21. River Oaks Station · `vta:ps-roak` · rank 1
22. Tasman Station · `vta:ps-tasm` · rank 0
23. Champion Station · `vta:ps-chmp` · rank 0
24. Lick Mill Station · `vta:ps-lick` · rank 0 · change for Regional rail
25. Great America Station · `vta:ps-gram` · rank 1
26. Old Ironsides Station · `vta:ps-oldi` · rank 0

### Holly Trolley · `vta:holly-trolley` · #9c6b3e · 6 stops · 2.9 km

1. Convention Center Station · `vta:ps-conv` · rank 0
2. San Antonio Station · `vta:64747` · rank 1
3. Santa Clara Station · `vta:64748` · rank 1
4. Saint James Station · `vta:64749` · rank 1
5. Japantown/Ayer Station · `vta:ps-japn` · rank 1
6. Civic Center Station · `vta:ps-civc` · rank 0

### Orange Line · `vta:orange-line` · #cc6600 · 26 stops · 28.6 km

1. Mountain View Station · `vta:mountain-view-station` · rank 0 · change for Caltrain
2. Whisman Station · `vta:ps-whis` · rank 2
3. Middlefield Station · `vta:ps-midd` · rank 2
4. Bayshore Nasa Station · `vta:ps-nasa` · rank 2
5. Moffett Park Station · `vta:ps-moff` · rank 2
6. Lockheed Martin Station · `vta:ps-lock` · rank 2
7. Borregas Station · `vta:ps-borr` · rank 2
8. Crossman Station · `vta:ps-crss` · rank 2
9. Fair Oaks Station · `vta:ps-fair` · rank 2
10. Vienna Station · `vta:ps-vien` · rank 2
11. Reamwood Station · `vta:ps-ream` · rank 2
12. Old Ironsides Station · `vta:ps-oldi` · rank 0
13. Great America Station · `vta:ps-gram` · rank 1
14. Lick Mill Station · `vta:ps-lick` · rank 0 · change for Regional rail
15. Champion Station · `vta:ps-chmp` · rank 0
16. Baypointe Station · `vta:ps-bayp` · rank 0
17. Cisco Station · `vta:ps-cisc` · rank 2
18. Alder Station · `vta:ps-aldr` · rank 2
19. Great Mall Station · `vta:ps-grml` · rank 2
20. Great Mall/Milpitas BART · `vta:great-mall-milpitas-bart` · rank 0 · change for BART
21. Cropley Station · `vta:ps-crop` · rank 2
22. Hostetter Station · `vta:ps-host` · rank 2
23. Berryessa Station · `vta:ps-brrs` · rank 2
24. Penitencia Creek Station · `vta:ps-penc` · rank 2
25. Mckee Station · `vta:ps-mkee` · rank 2
26. Alum Rock Station · `vta:ps-alum` · rank 0

## Muni Metro: 6 lines, 124 stations

### J · `muni:j` · #a96614 · 23 stops · 11.2 km

1. Embarcadero BART · `muni:embarcadero-bart` · rank 0 · change for BART, Ferries
2. Montgomery BART · `muni:montgomery-bart` · rank 0 · change for BART
3. Powell · `muni:powell` · rank 0 · change for BART
4. Civic Center BART · `muni:civic-center-bart` · rank 0 · change for BART
5. Van Ness Station · `muni:15419` · rank 0
6. Church Station · `muni:15726` · rank 0
7. Church St & 16th St · `muni:13984` · rank 2
8. Church St & 18th St · `muni:13987` · rank 2
9. Right Of Way/20th St · `muni:16214` · rank 2
10. Right Of Way/Liberty St · `muni:16221` · rank 2
11. Right Of Way/21st St · `muni:16216` · rank 2
12. Church St & 22nd St · `muni:13994` · rank 2
13. Church St & 24th St · `muni:13995` · rank 2
14. Church St & 26th St · `muni:18155` · rank 2
15. Church St & 28th St · `muni:18157` · rank 2
16. Church St & Day St · `muni:14004` · rank 2
17. 30th St & Dolores St · `muni:13537` · rank 2
18. San Jose Ave & Randall St · `muni:16277` · rank 2
19. San Jose Ave/Glen Park Station · `muni:14787` · rank 0 · change for BART
20. San Jose Ave & Santa Rosa Ave · `muni:16284` · rank 2
21. San Jose Ave & Santa Ynez Ave · `muni:16287` · rank 2
22. San Jose Ave & Ocean Ave · `muni:16274` · rank 0 · change for BART
23. Balboa Park BART/Mezzanine Level · `muni:15418` · rank 0 · change for BART

### K · `muni:k` · #437c93 · 21 stops · 13.1 km

1. The Embarcadero & Folsom St · `muni:14509` · rank 0
2. Embarcadero BART · `muni:embarcadero-bart` · rank 0 · change for BART, Ferries
3. Montgomery BART · `muni:montgomery-bart` · rank 0 · change for BART
4. Powell · `muni:powell` · rank 0 · change for BART
5. Civic Center BART · `muni:civic-center-bart` · rank 0 · change for BART
6. Van Ness Station · `muni:15419` · rank 0
7. Church Station · `muni:15726` · rank 0
8. Castro Station · `muni:15728` · rank 1
9. Forest Hill Station · `muni:15730` · rank 1
10. West Portal Station · `muni:16739` · rank 0
11. West Portal Ave & 14th Ave · `muni:16898` · rank 1
12. West Portal/Sloat/St Francis Circle · `muni:16503` · rank 0
13. Junipero Serra Blvd & Ocean Ave · `muni:17113` · rank 2
14. Ocean Ave & San Leandro Way · `muni:15806` · rank 2
15. Ocean Ave & Aptos Ave · `muni:15779` · rank 2
16. Ocean Ave & Fairfield Way · `muni:15788` · rank 2
17. Ocean Ave & Dorado Ter · `muni:15787` · rank 2
18. Ocean Ave & Miramar Ave · `muni:15797` · rank 2
19. Ocean Ave & Lee St · `muni:15794` · rank 2
20. Ocean Ave/Ccsf Pedestrian Bridge · `muni:15784` · rank 0 · change for BART
21. Balboa Park BART/Mezzanine Level · `muni:15418` · rank 0 · change for BART

### L · `muni:l` · #942d83 · 25 stops · 13.6 km

1. The Embarcadero & Folsom St · `muni:14509` · rank 0
2. Embarcadero BART · `muni:embarcadero-bart` · rank 0 · change for BART, Ferries
3. Montgomery BART · `muni:montgomery-bart` · rank 0 · change for BART
4. Powell · `muni:powell` · rank 0 · change for BART
5. Civic Center BART · `muni:civic-center-bart` · rank 0 · change for BART
6. Van Ness Station · `muni:15419` · rank 0
7. Church Station · `muni:15726` · rank 0
8. Castro Station · `muni:15728` · rank 1
9. Forest Hill Station · `muni:15730` · rank 1
10. West Portal Station · `muni:16739` · rank 0
11. Ulloa St & 14th Ave · `muni:18136` · rank 2
12. 15th Ave & Taraval St · `muni:13266` · rank 2
13. Taraval St & 19th Ave · `muni:16616` · rank 2
14. Taraval St & 23rd Ave · `muni:16620` · rank 2
15. Taraval St & 26th Ave · `muni:16622` · rank 2
16. Taraval St & 30th Ave · `muni:16626` · rank 2
17. Taraval St & 32nd Ave · `muni:16628` · rank 2
18. Taraval St & Sunset Blvd · `muni:16640` · rank 2
19. Taraval St & 40th Ave · `muni:16632` · rank 2
20. Taraval St & 42nd Ave · `muni:16634` · rank 2
21. Taraval St & 44th Ave · `muni:16636` · rank 2
22. 46th Ave & Taraval St · `muni:13599` · rank 2
23. 46th Ave & Ulloa St · `muni:13600` · rank 2
24. 46th Ave & Vicente St · `muni:13602` · rank 2
25. 47th Ave & Cutler Ave · `muni:17869` · rank 0

### M · `muni:m` · #008547 · 25 stops · 17.0 km

1. The Embarcadero & Folsom St · `muni:14509` · rank 0
2. Embarcadero BART · `muni:embarcadero-bart` · rank 0 · change for BART, Ferries
3. Montgomery BART · `muni:montgomery-bart` · rank 0 · change for BART
4. Powell · `muni:powell` · rank 0 · change for BART
5. Civic Center BART · `muni:civic-center-bart` · rank 0 · change for BART
6. Van Ness Station · `muni:15419` · rank 0
7. Church Station · `muni:15726` · rank 0
8. Castro Station · `muni:15728` · rank 1
9. Forest Hill Station · `muni:15730` · rank 1
10. West Portal Station · `muni:16739` · rank 0
11. West Portal Ave & 14th Ave · `muni:16898` · rank 1
12. West Portal/Sloat/St Francis Circle · `muni:16503` · rank 0
13. Right Of Way/Ocean Ave · `muni:16223` · rank 2
14. Right Of Way/Eucalyptus Dr · `muni:16219` · rank 2
15. 19th Ave & Winston/Stonestown · `muni:13403` · rank 2
16. 19th Ave & Holloway/Sf State · `muni:13358` · rank 2
17. 19th Ave & Randolph St · `muni:13376` · rank 2
18. Randolph St & Arch St · `muni:16172` · rank 2
19. Randolph St & Bright St · `muni:16174` · rank 2
20. Broad St & Orizaba Ave · `muni:13717` · rank 2
21. Broad St & Capitol Ave · `muni:13715` · rank 2
22. Broad St & Plymouth Ave · `muni:13718` · rank 2
23. San Jose Ave & Farallones St · `muni:16257` · rank 2
24. San Jose Ave & Lakeview Ave · `muni:16265` · rank 2
25. San Jose Ave & Niagra Ave · `muni:16269` · rank 0 · change for BART

### N · `muni:n` · #005b95 · 32 stops · 16.9 km

1. King St & 4th St · `muni:15239` · rank 0 · change for Caltrain
2. King St & 2nd St · `muni:15234` · rank 1
3. The Embarcadero & Brannan St · `muni:14506` · rank 1
4. The Embarcadero & Folsom St · `muni:14509` · rank 0
5. Embarcadero BART · `muni:embarcadero-bart` · rank 0 · change for BART, Ferries
6. Montgomery BART · `muni:montgomery-bart` · rank 0 · change for BART
7. Powell · `muni:powell` · rank 0 · change for BART
8. Civic Center BART · `muni:civic-center-bart` · rank 0 · change for BART
9. Van Ness Station · `muni:15419` · rank 0
10. Church St & Duboce Ave · `muni:14006` · rank 1
11. Duboce St/Noe St/Duboce Park · `muni:17252` · rank 1
12. Carl St & Cole St · `muni:13909` · rank 1
13. Carl St & Stanyan St · `muni:13914` · rank 1
14. Carl St & Hillway Ave · `muni:13912` · rank 1
15. Irving St & 2nd Ave · `muni:15118` · rank 1
16. Irving St & 6th Ave · `muni:18032` · rank 2
17. 9th Ave & Irving St · `muni:17999` · rank 2
18. Judah St & 9th Ave · `muni:15193` · rank 1
19. Judah St & 12th Ave · `muni:15195` · rank 1
20. Judah St & Funston Ave · `muni:15219` · rank 1
21. Judah St & 16th Ave · `muni:15198` · rank 2
22. Judah St & 19th Ave · `muni:15199` · rank 1
23. Judah St & 23rd Ave · `muni:15202` · rank 2
24. Judah St & 25th Ave · `muni:15203` · rank 1
25. Judah St & 28th Ave · `muni:15205` · rank 1
26. Judah St & 31st Ave · `muni:15207` · rank 1
27. Judah St & 34th Ave · `muni:15209` · rank 1
28. Judah St & Sunset Blvd · `muni:15224` · rank 1
29. Judah St & 40th Ave · `muni:15211` · rank 1
30. Judah St & 43rd Ave · `muni:15213` · rank 1
31. Judah St & 46th Ave · `muni:15215` · rank 1
32. Judah/La Playa/Ocean Beach · `muni:15223` · rank 0

### T · `muni:t` · #bf2b45 · 22 stops · 10.7 km

1. Bayshore Blvd & Sunnydale Ave · `muni:17396` · rank 0 · change for Caltrain
2. Bayshore Blvd & Blanken Ave · `muni:17395` · rank 1
3. Third Street & Le Conte Ave · `muni:17394` · rank 1
4. Third Street/Gilman/Paul · `muni:17342` · rank 1
5. Third Street & Carroll Ave · `muni:17343` · rank 1
6. Third Street & Williams Ave · `muni:17345` · rank 1
7. Third Street/Revere/Shafter · `muni:17393` · rank 1
8. Third Street/Oakdale/Palou · `muni:17392` · rank 1
9. Third Street/Kirkwood/La Salle · `muni:17391` · rank 1
10. Third Street/Hudson/Innes · `muni:17390` · rank 1
11. Third Street & Evans Ave · `muni:17352` · rank 1
12. Third Street & Marin St · `muni:17353` · rank 1
13. Third Street & 23rd St · `muni:17354` · rank 0 · change for Caltrain
14. Third Street & 20th St · `muni:17355` · rank 2
15. Ucsf Medical Center (Mariposa) · `muni:17356` · rank 2
16. Ucsf / Chase Center (16th St) · `muni:17357` · rank 2
17. Third Street & Mission Rock St · `muni:17358` · rank 2
18. King St & 4th St · `muni:15239` · rank 0 · change for Caltrain
19. 4th & Brannan · `muni:17872` · rank 0 · change for Caltrain
20. Yerba Buena/Moscone Station · `muni:17873` · rank 2
21. Union Square/Market St Station · `muni:17874` · rank 0 · change for BART
22. Chinatown - Rose Pak Station · `muni:17876` · rank 0

### On no line's list: 12

A line's list is one direction's. These are stops only the other direction's trips call at; the map puts each on the line that runs past it.

- 19th Ave & Junipero Serra Blvd · `muni:13361` · rank 2
- Church St & 29th St · `muni:13999` · rank 2
- Church St & 30th St · `muni:14000` · rank 2
- Irving St & 5th Ave · `muni:18031` · rank 2
- Irving St & 8th Ave · `muni:17996` · rank 2
- Judah St & 15th Ave · `muni:15197` · rank 2
- Judah St & 22nd Ave · `muni:15201` · rank 2
- San Jose Ave & Geneva Ave · `muni:16262` · rank 0
- Taraval St & 17th Ave · `muni:16615` · rank 2
- Taraval St & 22nd Ave · `muni:16619` · rank 2
- Ulloa St & Lenox Way · `muni:16738` · rank 2
- Wawona/46th Ave /Sf Zoo · `muni:16932` · rank 2

## Ferries: 12 lines, 15 stations

### Alameda Seaplane · `ferry:sea` · #df7a1c · 2 stops · 8.7 km

1. San Francisco Ferry Terminal · `ferry:san-francisco-ferry-terminal` · rank 0 · change for BART, Muni Metro
2. Alameda Seaplane Lagoon Ferry Terminal · `ferry:7207` · rank 0

### Angel Island - San Francisco Ferry · `ferry:aisf` · #cc3333 · 2 stops · 11.4 km

1. San Francisco Ferry Terminal · `ferry:san-francisco-ferry-terminal` · rank 0 · change for BART, Muni Metro
2. Angel Island-No Service to Tiburon · `ferry:43002` · rank 0

### Harbor Bay · `ferry:hb` · #c74a5d · 2 stops · 13.6 km

1. San Francisco Ferry Terminal · `ferry:san-francisco-ferry-terminal` · rank 0 · change for BART, Muni Metro
2. Harbor Bay Ferry Terminal · `ferry:7206` · rank 0

### Larkspur - San Francisco Ferry · `ferry:lssf` · #cc3333 · 2 stops · 20.8 km

1. San Francisco Ferry Terminal · `ferry:san-francisco-ferry-terminal` · rank 0 · change for BART, Muni Metro
2. Larkspur · `ferry:43004` · rank 0

### Oakland & Alameda · `ferry:oa` · #4fab47 · 2 stops · 10.1 km

1. San Francisco Ferry Terminal · `ferry:san-francisco-ferry-terminal` · rank 0 · change for BART, Muni Metro
2. Oakland Ferry Terminal · `ferry:7209` · rank 0

### Oakland Alameda Water Shuttle · `ferry:oas` · #ffd400 · 2 stops · 0.3 km

1. Alameda Bohol Circle Immigrant Park Dock · `ferry:7216` · rank 0
2. Oakland Jack London Square Water Shuttle Dock · `ferry:7215` · rank 0

### Richmond · `ferry:rch` · #004576 · 2 stops · 16.0 km

1. San Francisco Ferry Terminal · `ferry:san-francisco-ferry-terminal` · rank 0 · change for BART, Muni Metro
2. Richmond Ferry Terminal · `ferry:7211` · rank 0

### Sausalito - San Francisco Ferry · `ferry:sssf` · #cc3333 · 2 stops · 10.9 km

1. San Francisco Ferry Terminal · `ferry:san-francisco-ferry-terminal` · rank 0 · change for BART, Muni Metro
2. Sausalito · `ferry:43003` · rank 0

### South San Francisco · `ferry:ssf` · #851f83 · 3 stops · 23.9 km

1. South San Francisco Ferry Terminal · `ferry:7205` · rank 0
2. Oakland Ferry Terminal · `ferry:7209` · rank 0
3. Main Street Alameda Ferry Terminal · `ferry:7208` · rank 0

### Tiburon - San Francisco Ferry · `ferry:tbsf` · #cc3333 · 2 stops · 10.9 km

1. San Francisco Ferry Terminal · `ferry:san-francisco-ferry-terminal` · rank 0 · change for BART, Muni Metro
2. Tiburon-No Service to Angel Island · `ferry:43007` · rank 0

### Triangle Ferry · `ferry:tria` · #cc3333 · 4 stops · 24.2 km

1. San Francisco Ferry Terminal · `ferry:san-francisco-ferry-terminal` · rank 0 · change for BART, Muni Metro
2. Tiburon-No Service to Angel Island · `ferry:43007` · rank 0
3. Angel Island-No Service to Tiburon · `ferry:43002` · rank 0
4. San Francisco Ferry Terminal · `ferry:san-francisco-ferry-terminal` · rank 0 · change for BART, Muni Metro

### Vallejo · `ferry:vjo` · #008c99 · 3 stops · 46.0 km

1. San Francisco Ferry Terminal · `ferry:san-francisco-ferry-terminal` · rank 0 · change for BART, Muni Metro
2. Vallejo Ferry Terminal · `ferry:vallejo-ferry-terminal` · rank 2
3. Mare Island Ferry Terminal · `ferry:7213` · rank 0

## Regional rail: 2 lines, 19 stations

### Altamont Commuter Express · `rail:ace` · #77297d · 10 stops · 137.1 km

1. Stockton - Robert J Cabral Station · `rail:73758` · rank 0
2. Lathrop/Manteca Station · `rail:73586` · rank 2
3. Tracy Station · `rail:73872` · rank 2
4. Vasco Rd Station · `rail:73827` · rank 2
5. Livermore Station · `rail:73548` · rank 2
6. Pleasanton Station · `rail:73757` · rank 2
7. Fremont Station · `rail:73368` · rank 0
8. Great America · `rail:great-america` · rank 0 · change for VTA light rail
9. Santa Clara Caltrain · `rail:santa-clara-caltrain` · rank 0 · change for Caltrain
10. San Jose Diridon Station · `rail:san-jose-diridon-station` · rank 0 · change for Caltrain, VTA light rail

### Capitol Corridor · `rail:cc` · none published (its system's colour) · 13 stops · 170.1 km

1. San Jose Diridon Station · `rail:san-jose-diridon-station` · rank 0 · change for Caltrain, VTA light rail
2. Santa Clara Caltrain · `rail:santa-clara-caltrain` · rank 0 · change for Caltrain
3. Great America · `rail:great-america` · rank 0 · change for VTA light rail
4. Fremont Station · `rail:73368` · rank 0
5. Hayward · `rail:74429` · rank 2
6. Oakland Coliseum BART · `rail:oakland-coliseum-bart` · rank 0 · change for BART
7. Oakland Jack London · `rail:74655` · rank 1
8. Emeryville · `rail:74369` · rank 1
9. Berkeley · `rail:74259` · rank 1
10. Richmond BART/Amtrak · `rail:richmond-bart-amtrak` · rank 0 · change for BART
11. Martinez · `rail:74689` · rank 1
12. Suisun-Fairfield · `rail:74784` · rank 1
13. Fairfield-Vacaville · `rail:74338` · rank 0

