'use strict';
const path = require('path');
const CopyPlugin = require('copy-webpack-plugin');

module.exports = (env = {}) => ({
  context: path.join(__dirname, 'src'),
  devtool: env.production ? 'source-map' : 'eval-source-map',
  entry: {
    module: './module.ts',
  },
  externals: [
    // Grafana provides these at runtime — never bundle them
    'lodash',
    'moment',
    'rxjs',
    'rxjs/operators',
    'react',
    'react-dom',
    ({ request }, callback) => {
      if (/^@grafana\//.test(request)) {
        return callback(null, request);
      }
      return callback();
    },
  ],
  mode: env.production ? 'production' : 'development',
  module: {
    rules: [
      {
        test: /\.[tj]sx?$/,
        exclude: /node_modules/,
        use: {
          loader: 'ts-loader',
          options: { transpileOnly: true },
        },
      },
      {
        test: /\.css$/,
        use: ['style-loader', 'css-loader'],
      },
    ],
  },
  output: {
    clean: {
      // Preserve mage-built Go backend binaries (gpx_*) when webpack rewrites dist/.
      keep: /^gpx_/,
    },
    filename: '[name].js',
    path: path.join(__dirname, 'dist'),
    publicPath: `public/plugins/gnocchixyz-gnocchi-datasource/`,
    library: {
      type: 'amd',
    },
  },
  resolve: {
    extensions: ['.ts', '.tsx', '.js', '.jsx'],
  },
  plugins: [
    new CopyPlugin({
      patterns: [
        { from: 'plugin.json', to: '.' },
        { from: 'img', to: 'img', noErrorOnMissing: true },
        { from: '../README.md', to: '.' },
        { from: '../docs', to: 'docs', noErrorOnMissing: true },
      ],
    }),
  ],
});
