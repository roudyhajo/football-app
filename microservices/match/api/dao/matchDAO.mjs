"use strict";
import fetch from 'node-fetch';
import fs from 'fs';
import mongoose from "mongoose";
import Match from "../model/matchModel.mjs";

const FOOTBALL_DATA_API_KEY = process.env.FOOTBALL_DATA_API_KEY || '';
const FOOTBALL_DATA_COMPETITION = process.env.FOOTBALL_DATA_COMPETITION || 'FL1';
const MATCH_SYNC_INTERVAL_MS = Number(process.env.MATCH_SYNC_INTERVAL_MS || 3600000); // 1 heure

// Schéma de données des matchs
const schema = new mongoose.Schema({
    area: {
        id: { type: Number },
        name: { type: String },
        code: { type: String },
        flag: { type: String }
    },
    competition: {
        id: { type: Number },
        name: { type: String },
        code: { type: String },
        type: { type: String },
        emblem: { type: String }
    },
    season: {
        id: { type: Number },
        startDate: { type: Date },
        endDate: { type: Date },
        currentMatchday: { type: Number },
        winner: { type: Object }
    },
    id: { type: Number, required: true, unique: true },
    utcDate: { type: String, required: true },
    status: { type: String, required: true },
    matchday: { type: Number },
    stage: { type: String },
    group: { type: String },
    lastUpdated: { type: Date },
    homeTeam: {
        id: { type: Number },
        name: { type: String },
        shortName: { type: String },
        tla: { type: String },
        crest: { type: String }
    },
    awayTeam: {
        id: { type: Number },
        name: { type: String },
        shortName: { type: String },
        tla: { type: String },
        crest: { type: String }
    },
    score: {
        winner: { type: String },
        duration: { type: String },
        fullTime: { home: { type: Number }, away: { type: Number } },
        halfTime: { home: { type: Number }, away: { type: Number } }
    },
    odds: { type: Object },
    referees: [
        {
            id: { type: Number },
            name: { type: String },
            type: { type: String },
            nationality: { type: String }
        }
    ]
});


// Modèle de données des matchs
const MongoMatch = mongoose.model('matchesCollection', schema);

// Fonction pour lire les données des matchs depuis le fichier local (fallback / TEST)
function read() {
    return new Promise((resolve, reject) => {
        fs.readFile('api/data/json/matches.json', 'utf-8', (err, data) => {
            if (err) {
                console.log("erreur:", err);
                reject(err);
            } else {
                resolve(JSON.parse(data));
            }
        });
    });
}

function normalizeMatch(match) {
    if (match.homeTeam?.tla === 'RC ') match.homeTeam.tla = 'RC';
    if (match.awayTeam?.tla === 'RC ') match.awayTeam.tla = 'RC';
    return match;
}

// Synchronisation des matchs de la saison en cours depuis football-data.org
export async function syncMatchesFromAPI() {
    if (!FOOTBALL_DATA_API_KEY) {
        console.warn("FOOTBALL_DATA_API_KEY non définie, utilisation du fichier local si base vide.");
        return { synced: 0, source: 'none' };
    }

    const url = `https://api.football-data.org/v4/competitions/${FOOTBALL_DATA_COMPETITION}/matches`;
    const response = await fetch(url, {
        headers: { 'X-Auth-Token': FOOTBALL_DATA_API_KEY }
    });

    if (!response.ok) {
        throw new Error(`football-data.org error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    const matches = (data.matches || []).map(normalizeMatch);

    if (matches.length === 0) {
        return { synced: 0, source: 'api' };
    }

    // Supprime les matchs d'une ancienne saison si la saison a changé
    const currentSeasonId = matches[0]?.season?.id;
    if (currentSeasonId) {
        await MongoMatch.deleteMany({ 'season.id': { $ne: currentSeasonId } });
    }

    const ops = matches.map((match) => ({
        updateOne: {
            filter: { id: match.id },
            update: { $set: match },
            upsert: true
        }
    }));

    await MongoMatch.bulkWrite(ops);
    console.log(`Synchronisation réussie : ${matches.length} matchs mis à jour (saison ${currentSeasonId || 'courante'}).`);
    return { synced: matches.length, seasonId: currentSeasonId, source: 'api' };
}

const isMocha = process.argv.some((arg) => arg.includes("mocha"));

// Fonction asynchrone pour sauvegarder les matchs dans la base de données
export async function saveMatches() {
    try {
        if (!isMocha && FOOTBALL_DATA_API_KEY) {
            try {
                const result = await syncMatchesFromAPI();
                if (result.synced > 0) return;
            } catch (apiError) {
                console.error("Erreur sync API football-data.org, fallback JSON local:", apiError.message);
            }
        }

        const existingCount = await MongoMatch.countDocuments();
        if (existingCount > 0) {
            console.log(`Les matchs sont déjà présents en base (${existingCount}).`);
            return;
        }
        const matches = await read();
        const ops = matches.map((match) => ({
            updateOne: {
                filter: { id: match.id },
                update: { $set: normalizeMatch(match) },
                upsert: true
            }
        }));
        await MongoMatch.bulkWrite(ops);
        console.log("Tous les matchs locaux ont été sauvegardés avec succès.");
    } catch (error) {
        console.error("Erreur lors de la sauvegarde des matchs:", error);
    }
}

// Chargement initial + synchronisation périodique hors tests Mocha
saveMatches();
if (!isMocha && MATCH_SYNC_INTERVAL_MS > 0) {
    setInterval(() => {
        syncMatchesFromAPI().catch((err) =>
            console.error("Erreur lors de la synchro périodique des matchs:", err.message)
        );
    }, MATCH_SYNC_INTERVAL_MS);
}

/**
 * Objet d'Accès aux Données (DAO) des matchs pour récupérer des informations sur les matchs.
 */
export const matchDAO = {
    /**
     * Récupère tous les matchs de la saison actuelle.
     * @returns {Promise<Array<Match>>} Une promesse qui résout à un tableau d'objets Match représentant tous les matchs de la saison actuelle.
     */
    findAllMatch: async () => {
        const matches = await MongoMatch.find({})
        return matches.map(match => new Match(match))
    },

    /**
     * Récupère les matchs en cours ou programmés pour le futur.
     * @returns {Promise<Array<Match>>} Une promesse qui résout à un tableau d'objets Match représentant les matchs en cours ou à venir.
     */
    findCurrentMatch: async () => {
        const matches = await MongoMatch.find({});
        const matchFind =  matches.filter((match) => match.matchday === match.season.currentMatchday)
        return matchFind.map(match => new Match(match))
    },

    /**
     * Récupère les matchs pour un jour spécifique du championnat.
     * @param {number} day - Le jour du championnat pour lequel les matchs doivent être récupérés.
     * @returns {Promise<Array<Match>>} Une promesse qui résout à un tableau d'objets Match représentant les matchs du jour spécifié.
     * @throws {string} "No match found for this day" si aucun match n'est trouvé pour le jour spécifié.
     * @throws {string} "Invalid match day type" si le jour spécifié n'est pas un nombre.
     */
    findMatchByDay: async (day) =>  {
        try {
            const matches = await MongoMatch.find({matchday: day})
            if (matches.length === 0) {
                return Promise.reject("No match found for this day")
            }
            return matches.map(match => new Match(match))
        } catch (e) {
            return Promise.reject("Invalid match day type")
        }
    },

    /**
     * Récupère un match par son identifiant.
     * @param {string} id - L'identifiant du match à récupérer.
     * @returns {Promise<Match|null>} Une promesse qui résout à un objet Match s'il est trouvé, ou null s'il n'y a pas de match avec l'identifiant spécifié.
     * @throws {string} "Invalid match ID type" si l'identifiant spécifié n'est pas un nombre.
     */
    findMatchById: async (id) => {
        try {
            const match = await MongoMatch.findOne({ id: id });
            return match ? new Match(match) : null;
        } catch (error) {
            return Promise.reject("Invalid match ID type")
        }
    }
}