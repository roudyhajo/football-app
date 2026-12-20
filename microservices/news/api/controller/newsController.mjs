"use strict";

import NewsDao from "../dao/newsDAO.mjs";


const newsController = {
    findAllNews: async () => {
        return await NewsDao.findAllNews();
    },
    refreshNews: async () => {
        return await NewsDao.refresh();
    }
}

export default newsController