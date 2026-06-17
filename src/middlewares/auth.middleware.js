import jwt from 'jsonwebtoken';

const verifyAuthorization = (req, res, next) => {
    const authHeader = req.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'Invalid or missing token.' });
    }
    const token = authHeader.split(' ')[1];
    try {
        const payload = jwt.verify(token, process.env.JWT_ACCESS_KEY);
        req.user = payload;
        next();
    } catch (error) {
        console.error(error);
        if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
            return res.status(401).json({ message: error.message });
        }
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

export { verifyAuthorization };