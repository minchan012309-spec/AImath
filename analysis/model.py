import numpy as np


class Perceptron:
    """s = w·z + b, bot if s >= 0.
    정답은 봇 +1, 사람 -1. 손실은 오차 제곱의 평균, 경사하강법으로 w, b를 찾는다."""

    def __init__(self, lr=0.1, epochs=400):
        self.lr, self.epochs = lr, epochs

    def fit(self, X, y):
        self.mu, self.sd = X.mean(0), X.std(0) + 1e-9
        Z = (X - self.mu) / self.sd
        self.w, self.b = np.zeros(Z.shape[1]), 0.0
        self.loss = []
        t = np.where(y == 1, 1.0, -1.0)
        wt = np.where(y == 1, 0.5 / max((y == 1).sum(), 1), 0.5 / max((y == 0).sum(), 1))
        for _ in range(self.epochs):
            err = Z @ self.w + self.b - t
            self.loss.append(float((wt * err ** 2).sum()))
            g = 2 * err * wt
            self.w -= self.lr * (Z.T @ g)
            self.b -= self.lr * g.sum()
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
