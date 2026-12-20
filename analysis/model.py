import numpy as np


class Perceptron:
    """s = w·x + b,  bot if s >= 0.
    Weights are found with gradient descent on the log-loss of sigmoid(s),
    then the hard threshold is used for the actual decision."""

    def __init__(self, lr=0.3, epochs=400):
        self.lr, self.epochs = lr, epochs

    def fit(self, X, y):
        self.mu, self.sd = X.mean(0), X.std(0) + 1e-9
        Z = (X - self.mu) / self.sd
        self.w, self.b = np.zeros(Z.shape[1]), 0.0
        self.loss = []
        n = len(y)
        for _ in range(self.epochs):
            p = 1 / (1 + np.exp(-(Z @ self.w + self.b)))
            p = np.clip(p, 1e-9, 1 - 1e-9)
            self.loss.append(float(-(y * np.log(p) + (1 - y) * np.log(1 - p)).mean()))
            g = p - y
            self.w -= self.lr * (Z.T @ g) / n
            self.b -= self.lr * g.mean()
        return self

    def score(self, X):
        return ((X - self.mu) / self.sd) @ self.w + self.b

    def predict(self, X, a=0.0):
        return (self.score(X) >= a).astype(int)


def confusion(y, p):
    tp = int(((y == 1) & (p == 1)).sum())
    fp = int(((y == 0) & (p == 1)).sum())
    fn = int(((y == 1) & (p == 0)).sum())
    tn = int(((y == 0) & (p == 0)).sum())
    prec = tp / (tp + fp) if tp + fp else 1.0
    rec = tp / (tp + fn) if tp + fn else 0.0
    return dict(tp=tp, fp=fp, fn=fn, tn=tn, precision=prec, recall=rec,
                accuracy=(tp + tn) / max(len(y), 1))
