"use strict";
import fs from "fs";
import fetch from "node-fetch";
import Team from "../model/teamModel.mjs";
import {mongoose} from "mongoose";

const MATCH_SERVICE_URL = process.env.MATCH_SERVICE_URL || "http://localhost:8010";
const FOOTBALL_DATA_API_KEY = process.env.FOOTBALL_DATA_API_KEY || "";
const FOOTBALL_DATA_COMPETITION = process.env.FOOTBALL_DATA_COMPETITION || "FL1";
const TEAM_SYNC_INTERVAL_MS = Number(process.env.TEAM_SYNC_INTERVAL_MS || 86400000); // 24 heures

const DEFAULT_AVATAR =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#e5e7eb"/><circle cx="60" cy="44" r="22" fill="#9ca3af"/><path d="M22 108c0-21 17-34 38-34s38 13 38 34" fill="#9ca3af"/></svg>'
    );

// Schéma de données des équipes
const schema = new mongoose.Schema({
    id: { type: Number, required: true },
    name: { type: String, required: true },
    code: { type: String, required: true, unique: true },
    country: { type: String, default: "France" },
    founded: { type: Number, default: 0 },
    national: { type: Boolean, default: false },
    logo: { type: String, default: "" },
    venue: { type: Object, default: {} },
    players: { type: Array, default: [] }
});

// Modèle de données des équipes
const MongoTeam = mongoose.model('teamCollection', schema);

function read() {
    return new Promise((resolve, reject) => {
        fs.readFile('api/data/json/teams.json', 'utf-8', (err, data) => {
            if (err) {
                reject(err);
            } else {
                resolve(JSON.parse(data));
            }
        });
    });
}

function normalizePosition(position) {
    const p = (position || "").toLowerCase();
    if (p.includes("goalkeeper")) return "Goalkeeper";
    if (p.includes("defen") || p.includes("back")) return "Defender";
    if (p.includes("midfield")) return "Midfielder";
    if (p.includes("offen") || p.includes("forward") || p.includes("wing") || p.includes("striker") || p.includes("attack")) {
        return "Attacker";
    }
    return "Midfielder";
}

function computeAge(dateOfBirth) {
    if (!dateOfBirth) return "-";
    const diff = Date.now() - new Date(dateOfBirth).getTime();
    return Math.floor(diff / (1000 * 60 * 60 * 24 * 365.25));
}

export async function syncTeamsFromAPI() {
    if (!FOOTBALL_DATA_API_KEY) {
        console.warn("FOOTBALL_DATA_API_KEY non définie, utilisation du fichier local si base vide.");
        return { synced: 0, source: "none" };
    }

    const url = `https://api.football-data.org/v4/competitions/${FOOTBALL_DATA_COMPETITION}/teams`;
    const response = await fetch(url, {
        headers: { "X-Auth-Token": FOOTBALL_DATA_API_KEY }
    });

    if (!response.ok) {
        throw new Error(`football-data.org teams error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    const apiTeams = data.teams || [];
    if (apiTeams.length === 0) {
        return { synced: 0, source: "api" };
    }

    // Charge les images de stades/joueurs connues depuis le JSON local pour enrichir l'affichage
    const localVenueByCode = new Map();
    const localPhotoByName = new Map();
    try {
        const localTeams = await read();
        for (const lt of localTeams) {
            const code = (lt.team?.newCodes || lt.team?.code || "").trim();
            if (code && lt.venue?.image) {
                localVenueByCode.set(code, lt.venue);
            }
            for (const pl of lt.players || []) {
                if (pl.name && pl.photo) {
                    localPhotoByName.set(pl.name.toLowerCase(), pl.photo);
                }
            }
        }
    } catch {
        // Ignoré si le fichier local est absent
    }

    const activeCodes = [];
    const ops = apiTeams.map((t) => {
        const code = t.tla === "RC " ? "RC" : (t.tla || t.shortName?.slice(0, 3).toUpperCase() || String(t.id));
        activeCodes.push(code);

        const localVenue = localVenueByCode.get(code);
        const venue = {
            name: t.venue || localVenue?.name || "",
            image: localVenue?.image || ""
        };

        const players = (t.squad || []).map((pl, idx) => ({
            id: pl.id || idx + 1,
            name: pl.name,
            number: pl.shirtNumber || idx + 1,
            age: computeAge(pl.dateOfBirth),
            position: normalizePosition(pl.position),
            photo: localPhotoByName.get((pl.name || "").toLowerCase()) || DEFAULT_AVATAR
        }));

        const doc = {
            id: t.id,
            name: t.name,
            code,
            country: t.area?.name || "France",
            founded: t.founded || 0,
            national: false,
            logo: t.crest || "",
            venue,
            players
        };

        return {
            updateOne: {
                filter: { code },
                update: { $set: doc },
                upsert: true
            }
        };
    });

    await MongoTeam.deleteMany({ code: { $nin: activeCodes } });
    await MongoTeam.bulkWrite(ops);
    console.log(`Synchronisation réussie : ${apiTeams.length} équipes mises à jour.`);
    return { synced: apiTeams.length, source: "api" };
}

const isMocha = process.argv.some((arg) => arg.includes("mocha"));

// Fonction asynchrone pour sauvegarder les équipes dans la base de données
export async function saveTeams() {
    try {
        if (!isMocha && FOOTBALL_DATA_API_KEY) {
            try {
                const result = await syncTeamsFromAPI();
                if (result.synced > 0) return;
            } catch (apiError) {
                console.error("Erreur sync équipes football-data.org, fallback JSON local:", apiError.message);
            }
        }

        const existingCount = await MongoTeam.countDocuments();
        if (existingCount > 0) {
            console.log(`Les équipes sont déjà présentes en base (${existingCount}).`);
            return;
        }
        const teams = await read();
        for (const team of teams) {
            const newTeam = new MongoTeam(new Team({
                id : team.team.id,
                name : team.team.name,
                code : team.team.newCodes,
                country : team.team.country,
                founded : team.team.founded,
                national : team.team.national,
                logo : team.team.logo,
                venue : team.venue,
                players : team.players
            }));
            await newTeam.save();
        }
        console.log("Toutes les équipes locales ont été sauvegardées avec succès.");
    } catch (error) {
        console.error("Erreur lors de la sauvegarde des équipes:", error);
    }
}

await saveTeams();
if (!isMocha && TEAM_SYNC_INTERVAL_MS > 0) {
    setInterval(() => {
        syncTeamsFromAPI().catch((err) =>
            console.error("Erreur lors de la synchro périodique des équipes:", err.message)
        );
    }, TEAM_SYNC_INTERVAL_MS);
}

// fonction pour créer le classement
async function getClassement() {
    const res = await fetch(`${MATCH_SERVICE_URL}/api/match`)
    const dataMatch = await res.json()
    const dataTeam = await teamDAO.findAll()

    const classement = []

    const matchFinished = dataMatch.filter(match => match.status === 'FINISHED')

    // récupérer les équipes
    dataTeam.forEach(team => {
        classement.push({code: team.code, logo: team.logo, name: team.name, score : 0, win: 0, draw: 0, loose: 0, goalFor: 0, goalAgainst: 0, diff: 0})
    })

    // faire le classement à partir des matchs terminés
    dataTeam.forEach((team, index) => {
        matchFinished.forEach(match => {
            const homeMatch = match.homeTeam?.tla === team.code
            const awayMatch = match.awayTeam?.tla === team.code
            const winner = match.score?.winner

            if (homeMatch || awayMatch) {
                const homeGoals = match.score?.fullTime?.home ?? 0
                const awayGoals = match.score?.fullTime?.away ?? 0
                classement[index].goalFor += homeMatch ? homeGoals : awayGoals
                classement[index].goalAgainst += homeMatch ? awayGoals : homeGoals
                classement[index].diff += homeMatch ? homeGoals - awayGoals : awayGoals - homeGoals

                if ((winner === 'HOME_TEAM' && homeMatch) || (winner === 'AWAY_TEAM' && awayMatch)) {
                    classement[index].win += 1
                    classement[index].score += 3
                } else if ((winner === 'AWAY_TEAM' && homeMatch) || (winner === 'HOME_TEAM' && awayMatch)) {
                    classement[index].loose += 1
                } else if (winner === 'DRAW') {
                    classement[index].draw += 1
                    classement[index].score += 1
                }
            }
        })
    })

    // trier le classement selon les points, puis différence de buts, puis buts marqués
    classement.sort((a, b) => (b.score - a.score) || (b.diff - a.diff) || (b.goalFor - a.goalFor))

    return classement
}


const teamDAO = {
    // Renvoie la liste des équipes simplifiée
    findAll: async () => {
        const teams = await MongoTeam.find({})
        return teams.map(team => new Team(team).getResume())
    },
    // Renvoie les informations détaillées d'une équipe en fonction de son code
    findTeamByCode: async (code) => {
        try {
            const team = await MongoTeam.findOne({code: code})
            return team ? new Team(team) : null
        } catch (e) {
            return Promise.reject("Invalid team code type")
        }
    },
    // Renvoie le classement des équipes
    findRank: async () => {
        return await getClassement()
    },
}

export default teamDAO