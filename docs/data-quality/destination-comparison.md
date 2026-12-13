| Destination | Data readiness | RAG readiness | Planner readiness | Map readiness |
|---|---|---|---|---|
| Jaipur | PARTIAL | partial (29 docs) | not_ready | partial |
| Varanasi | PARTIAL | fail (0 docs) | not_ready | not_ready |

## Canonical pack coverage

| Destination | Places | Hotels | Restaurants | Experiences | Events | Images | Record-level coordinate candidates | Unavailable categories |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| Jaipur | 6 | 2 | 2 | 1 | 2 | 2 | 6 | none |
| Varanasi | 4 | 0 | 0 | 0 | 0 | 0 | 0 | hotels, restaurants, experiences, events, seasonal, travelGuide, images |

Destination records are admitted to RAG only when source policy allows indexing; source references alone do not grant permission.
Place coordinate counts use record-level status and sourceRefs. They are not field-level provenance certification or RAG evidence counts.

### Jaipur source references

- [City Palace Museum Jaipur official website](https://citypalace.org/) — terms_unclear
- [Ministry of Culture Indian Museums directory: City Palace Museum Jaipur](https://www.culture.gov.in/files/inline-documents/Directory_of_Indian_Museums_080620231.pdf) — terms_unclear
- [Indira Gandhi National Centre for the Arts heritage record: Albert Hall](https://ignca.gov.in/asi_reports/RJJPR_033.pdf) — terms_unclear
- [Jaipur District Disaster Management Plan 2025](https://dmrelief.rajasthan.gov.in/content/dam/dmr/files/documents/ddmp2025/Jaipur.pdf) — terms_unclear
- [Jaipur Municipal Corporation Heritage Cell city profile](https://pinkcity.jaipurmcheritage.org/Cityexplorepage/CityProfile.aspx) — terms_unclear
- [Jaipur Municipal Corporation City Profile](https://jaipurmc.org/Presentation/AboutMcjaipur/CityProfile.aspx) — terms_unclear
- [OpenStreetMap Jaipur place features](https://www.openstreetmap.org/) — odbl_share_alike
- [Rajasthan Tourism Amber Palace page](https://www.tourism.rajasthan.gov.in/amber-palace.html) — attribution_required
- [Rajasthan Tourism website copyright policy](https://www.tourism.rajasthan.gov.in/circulars-and-policies/privacy-policy.html) — terms_reference
- [Rajasthan Tourism Hawa Mahal page](https://www.tourism.rajasthan.gov.in/hawa-mahal.html) — attribution_required
- [Rajasthan Tourism Jaipur heritage walk guide](https://www.tourism.rajasthan.gov.in/content/dam/rajasthan-tourism/english/pdf/Heritage_Walk_Mail.pdf) — attribution_required
- [Rajasthan Tourism Jaipur page](https://www.tourism.rajasthan.gov.in/jaipur.html) — attribution_required
- [Rajasthan Tourism Jaipur destination page](https://www.tourism.rajasthan.gov.in/jaipur.html) — attribution_required
- [Rajasthan Tourism Nahargarh Fort page](https://www.tourism.rajasthan.gov.in/nahargarh-fort.html) — attribution_required
- [Rajasthan Tourism fairs and festivals calendar 2024-2030](https://www.tourism.rajasthan.gov.in/content/dam/rajasthan-tourism/english/pdf/FairsandFestivals.pdf) — attribution_required
- [Rajasthan Tourism Development Corporation Hotel Jaipur listing](https://rtdc.tourism.rajasthan.gov.in/Client/HotelDetails.aspx?HotelID=JaipurAshokRSHCL) — terms_unclear
- [RTDC Hotel Swagatam official listing](https://www.rtdc.tourism.rajasthan.gov.in/Client/HotelDetails.aspx?HotelID=JaipurSwagatam) — terms_unclear
- [RTDC Durg Cafeteria (Padao Restaurant) listing](https://www.rtdc.tourism.rajasthan.gov.in/Pdf/Hotel%20Contact%20List.pdf) — terms_unclear
- [UNESCO World Heritage Centre Jantar Mantar nomination](https://whc.unesco.org/uploads/nominations/1338.pdf) — attribution_required
- [UNESCO Rajasthan Hill Forts nomination dossier](https://whc.unesco.org/uploads/nominations/247rev.pdf) — attribution_required
- [Wikimedia Commons: City Palace, Jaipur in India](https://commons.wikimedia.org/wiki/File:City_Palace,_Jaipur_in_India.jpg) — attribution_required
- [Wikimedia Commons: Hawa Mahal in Jaipur, India](https://commons.wikimedia.org/wiki/File:Hawa_Mahal_in_Jaipur,_India.jpg) — attribution_required

### Varanasi source references

- [Shri Kashi Vishwanath Temple official website](https://www.shrikashivwanath.org/) — terms_unclear
- [District Varanasi Government tourism page](https://varanasi.nic.in/tourism/) — terms_unclear
- [District Varanasi Government tourist places](https://varanasi.nic.in/tourist-places/) — terms_unclear


Each destination is evaluated by the same manifest loader, canonical schemas, provenance checks, RAG corpus generator, and readiness evaluator. No city-specific success override is applied.
