const API_URL = process.env.REACT_APP_TEAM_API_URL ?? "http://localhost:8040"

/**
 * DAO Pour les équipes
 */
const TeamDAO = {
    /**
     * Récupère toutes les équipes du championnat
     * @returns {Promise<any>}
     */
    returnTeams : async () => {
        let url = `${API_URL}/api/team`
        const res = await fetch(url)
        const data = await res.json()
        return data
    },

    /**
     * Récupère une équipe par son code
     * @param code {number} code de l'équipe
     * @returns {Promise<any>}
     */
    returnTeamByCode : async (code) => {
        let url = `${API_URL}/api/team/` + code
        const res = await fetch(url)
        const data = await res.json()
        return data
    },

    /**
     * Récupère les classements des équipes du championnat
     * @returns {Promise<any>}
     */
    returnRanks: async () => {
        let url = `${API_URL}/api/team/ranks`
        const res = await fetch(url)
        const data = await res.json()
        return data
    },

 
}

export default TeamDAO