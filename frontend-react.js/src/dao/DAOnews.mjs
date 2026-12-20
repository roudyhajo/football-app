const API_URL = process.env.REACT_APP_NEWS_API_URL ?? "http://localhost:8020"

/**
 * DAO pour les actualités
 */
const NewsDao = {
    /**
     * Récupère toutes les actualités
     * @returns {Promise<any>}
     */
    returnAllArticles : async() => {
        const url = `${API_URL}/api/news`
        try {
            const res = await fetch(url)
            const data = await res.json()
            return data
        } catch (error) {
            console.error('Erreur lors du chargement des actualités:', error);
        }
    }
}

export default NewsDao
