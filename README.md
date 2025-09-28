# 4legs2 Quadruped Demo

[参考論文 (Tsuchiya et al., Robot Brain CREST)](http://www.ynl.t.u-tokyo.ac.jp/project/RobotBrainCREST/publications/pdf/tsuchiya/4_06.pdf)

## やりたいこと / できること

- 三次元シーンで胴体と 4 本脚を持つロボットの歩行を可視化する
- Cannon-es のワールド上で脚リンクを運動させ、リアルタイムの HUD に以下を表示する
  - 脚の位相・接地状態・推定荷重
  - ヒップ／ヒザ関節角度、脚先高さ、姿勢情報
- カメラとロボットの相対配置を固定し、歩行を追尾しながら観察できる
- 画面右上のコントロールパネルから歩行パラメータを調整可能
  - 歩行周期、デューティ比、ステップ幅、スイング高さ、接地クリアランス
  - 身体の揺れ量、速度スケール
- 調整したパラメータは即座にレンダリングへ反映され、挙動や HUD 表示で確認できる

## セットアップ

`
pnpm install
`

## 開発サーバーの起動

`
pnpm dev
`

Vite のローカル URL が表示されるのでブラウザでアクセスしてください。右上の UI で歩行パラメータを変更し、左上の HUD で状態を観察できます。

## Lint

`
pnpm lint
`
