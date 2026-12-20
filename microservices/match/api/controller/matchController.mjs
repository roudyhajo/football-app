"use strict";

import {matchDAO, syncMatchesFromAPI} from "../dao/matchDAO.mjs";

const matchController = {
    // Renvoie tous les matchs de la saison
    findAllMatch: async () => {
        return await matchDAO.findAllMatch();
    },
    // Renvoie les matchs en cours ou à venir
    findCurrentMatch: async () => {
        return await matchDAO.findCurrentMatch();
    },
    // Renvoie les matchs d'une journée du championnat
    findMatchByDay: async (day) => {
        return await matchDAO.findMatchByDay(day);
    },
    // Recherche un match par son id
    findMatchById: async (id) => {
        return await matchDAO.findMatchById(id);
    },
    // Force une synchronisation manuelle depuis l'API
    refreshMatches: async () => {
        return await syncMatchesFromAPI();
    }
}

export default matchController